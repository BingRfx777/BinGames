using System.Security.Cryptography;

sealed class RoomError(string message, int status = 400) : Exception(message)
{
    public int Status { get; } = status;
}

sealed record PlayingCard(string Suit, string Rank, int Value)
{
    public string Id => Rank + Suit;
}
sealed record Move(int Player, PlayingCard Card);
sealed record RoundScore(int Contract, int Tricks, bool Made, int Over, int NilScore, int Penalty, int Bags, int Delta);
sealed record Player(string Name, string Token, string Avatar = "initial");
sealed record OpenTable(string Id, string Name, int Players, int Capacity);

sealed class RoomStore
{
    private readonly object gate = new();
    private readonly Dictionary<string, GameRoom> rooms = new();

    // Public discovery lists only open, recently active tables and their seat counts.
    // Player tokens and private card data are never included.
    public object OpenTables()
    {
        lock (gate)
        {
            DateTime activeCutoff = DateTime.UtcNow.AddMinutes(-3);
            return rooms.Values.Where(r => r.CanJoin && r.LastActivity >= activeCutoff)
                .OrderBy(r => r.TableName, StringComparer.OrdinalIgnoreCase)
                .ThenBy(r => r.Code)
                .Select(r => new OpenTable(r.Code, r.TableName, r.PlayerCount, 4))
                .ToArray();
        }
    }
    public object Create(string? name, string? avatar = null)
    {
        lock (gate)
        {
            foreach (var key in rooms.Where(x => DateTime.UtcNow - x.Value.LastActivity > TimeSpan.FromHours(12)).Select(x => x.Key).ToArray()) rooms.Remove(key);
            if (rooms.Count >= 500) throw new RoomError("The server has too many active rooms. Try again later.", 503);
            string playerName = ValidName(name);
            string playerAvatar = AvatarProfile.Validate(avatar);
            string code;
            do { code = MakeCode(); } while (rooms.ContainsKey(code));
            var room = new GameRoom(code);
            rooms.Add(code, room);
            return room.AddPlayer(playerName, playerAvatar);
        }
    }
    public object Join(string code, string? name, string? avatar = null)
    {
        lock (gate) return Find(code).AddPlayer(ValidName(name), AvatarProfile.Validate(avatar));
    }
    public object State(string code, string token)
    {
        lock (gate)
        {
            var room = Find(code); var player = room.Auth(token);
            room.Advance(); return room.Snapshot(player);
        }
    }
    public object Act(string code, string token, string action, RoomRequest request)
    {
        lock (gate)
        {
            var room = Find(code); var player = room.Auth(token);
            room.Advance();
            if (action == "leave") { room.Leave(player); if (room.Empty) rooms.Remove(room.Code); return new { left = true }; }
            room.Action(player, action, request);
            return room.Snapshot(player);
        }
    }
    private GameRoom Find(string code)
    {
        if (!rooms.TryGetValue(code.Trim().ToUpperInvariant(), out var room)) throw new RoomError("That table is no longer available. Refresh the open tables and choose another.", 404);
        return room;
    }
    private static string ValidName(string? name)
    {
        name = name?.Trim();
        if (string.IsNullOrWhiteSpace(name) || name.Length > 24 || name.Any(char.IsControl)) throw new RoomError("Enter a name from 1 to 24 characters.");
        return name;
    }
    private static string MakeCode()
    {
        const string chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
        return new string(Enumerable.Range(0, 6).Select(_ => chars[RandomNumberGenerator.GetInt32(chars.Length)]).ToArray());
    }
}

sealed class GameRoom(string code)
{
    public string Code { get; } = code;
    public DateTime LastActivity { get; private set; } = DateTime.UtcNow;
    private readonly Player?[] players = new Player?[4];
    private static readonly string[] botNames = ["Atlas", "Mason", "Violet", "Jade"];
    private static readonly string[] suits = ["♠", "♥", "♣", "♦"];
    private static readonly string[] ranks = ["2","3","4","5","6","7","8","9","10","J","Q","K","A"];
    private readonly List<PlayingCard>[] hands = [[], [], [], []];
    private readonly int?[] bids = new int?[4];
    private readonly bool[] revealed = new bool[4];
    private readonly int[] taken = new int[4];
    private readonly int[] scores = new int[2];
    private readonly int[] bags = new int[2];
    private readonly List<Move> trick = [];
    private readonly List<Move[]> history = [];
    private readonly List<string> logs = [];
    private RoundScore[]? results;
    private string phase = "lobby";
    private bool broken;
    private int round = 1, trickNumber = 1, turn, host = -1, revision, winningPlayer = -1;
    private DateTime readyAt = DateTime.UtcNow;
    public bool Empty => players.All(p => p == null);
    public int PlayerCount => players.Count(p => p != null);
    public bool CanJoin => phase == "lobby" && host >= 0 && PlayerCount < 4;
    public string TableName => host >= 0 ? Name(host) + "’s table" : "Spades table";
    private bool GameOver => (scores.Max() >= 500 || scores.Min() <= -200) && scores[0] != scores[1];
    private string Name(int p) => players[p]?.Name ?? botNames[p];
    private void Touch() { revision++; LastActivity = DateTime.UtcNow; }
    private void Log(string message) { logs.Insert(0, message); if (logs.Count > 30) logs.RemoveAt(30); }

    public object AddPlayer(string name, string avatar = "initial")
    {
        if (phase != "lobby") throw new RoomError("This match has already started.");
        int seat = new[] { 0, 2, 1, 3 }.FirstOrDefault(i => players[i] == null, -1);
        if (seat < 0) throw new RoomError("This room is full.");
        string token = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
        players[seat] = new Player(name, token, avatar);
        if (host < 0) host = seat;
        Log(name + " joined the table.");
        Touch();
        return new { code = Code, token, state = Snapshot(seat) };
    }
    public int Auth(string token)
    {
        int index = Array.FindIndex(players, p => p != null && p.Token == token);
        if (index < 0) throw new RoomError("Your room session has ended. Join another room.", 401);
        LastActivity = DateTime.UtcNow;
        return index;
    }
    public object Snapshot(int p)
    {
        bool show = phase != "lobby" && revealed[p];
        var legal = phase == "play" && turn == p ? Legal(p).Select(c => c.Id).ToArray() : Array.Empty<string>();
        return new {
            code = Code, tableName = TableName, seat = p, host, revision, phase, round, trickNumber, turn, broken, winningPlayer,
            players = Enumerable.Range(0, 4).Select(i => new {
                name = Name(i), avatar = players[i]?.Avatar ?? "initial", human = players[i] != null, occupied = players[i] != null || phase != "lobby",
                bid = bids[i], taken = taken[i], cards = hands[i].Count, host = host == i
            }).ToArray(),
            hand = show ? hands[p].ToArray() : Array.Empty<PlayingCard>(),
            revealed = revealed[p], legal, trick = trick.ToArray(), scores = scores.ToArray(), bags = bags.ToArray(),
            logs = logs.ToArray(), results, gameOver = GameOver
        };
    }
    public void Leave(int p)
    {
        Log(Name(p) + " left the table. " + (phase == "lobby" ? "" : "A computer takes their seat."));
        players[p] = null;
        if (host == p) host = Array.FindIndex(players, x => x != null);
        if (phase == "bid" && bids[p] == null) { bids[p] = ExpertSpades.Estimate(hands[p], p, (round - 1) % 4); revealed[p] = true; MaybeStart(); }
        Touch();
    }
    public void Action(int p, string action, RoomRequest request)
    {
        switch (action)
        {
            case "avatar":
                var profile = players[p] ?? throw new RoomError("Your room session has ended.", 401);
                players[p] = profile with { Avatar = AvatarProfile.Validate(request.Avatar) };
                Touch(); break;
            case "start":
                HostOnly(p);
                if (phase != "lobby") throw new RoomError("The match has already started.");
                BeginRound(); break;
            case "reveal":
                if (phase != "bid" || bids[p] != null) throw new RoomError("Bidding is already complete for your seat.");
                revealed[p] = true; Touch(); break;
            case "bid":
                if (phase != "bid" || bids[p] != null) throw new RoomError("You have already bid.");
                int b = request.Bid ?? -2;
                if (b < -1 || b > 13 || (b == -1 && revealed[p]) || (b != -1 && !revealed[p])) throw new RoomError("Choose a valid bid. Blind nil is only available before revealing your hand.");
                bids[p] = b; revealed[p] = true;
                Log(Name(p) + " bid " + (b == -1 ? "blind nil" : b == 0 ? "nil" : b.ToString()) + ".");
                MaybeStart(); Touch(); break;
            case "play":
                if (phase != "play" || turn != p) throw new RoomError("Wait for your turn.");
                var card = Legal(p).FirstOrDefault(c => c.Id == request.CardId);
                if (card == null) throw new RoomError("That card cannot be played. Follow the leading suit if possible.");
                Play(p, card); break;
            case "next":
                HostOnly(p);
                if (phase != "result") throw new RoomError("The round is still in progress.");
                if (GameOver) { round = 1; Array.Clear(scores); Array.Clear(bags); logs.Clear(); }
                else round++;
                BeginRound(); break;
            default: throw new RoomError("Unknown action.", 404);
        }
    }
    private void HostOnly(int p) { if (p != host) throw new RoomError("Only the host can do this.", 403); }
    private void BeginRound()
    {
        var deck = suits.SelectMany(s => ranks.Select((r, i) => new PlayingCard(s, r, i + 2))).ToArray();
        for (int i = deck.Length - 1; i > 0; i--) { int j = Random.Shared.Next(i + 1); (deck[i], deck[j]) = (deck[j], deck[i]); }
        for (int p = 0; p < 4; p++)
        {
            hands[p].Clear();
            hands[p].AddRange(deck.Skip(p * 13).Take(13).OrderBy(c => Array.IndexOf(suits, c.Suit)).ThenByDescending(c => c.Value));
            taken[p] = 0;
            bids[p] = players[p] == null ? ExpertSpades.Estimate(hands[p], p, (round - 1) % 4) : null;
            revealed[p] = players[p] == null;
        }
        trick.Clear(); history.Clear(); results = null; broken = false; phase = "bid"; trickNumber = 1;
        turn = (round - 1) % 4; winningPlayer = -1;
        Log("Round " + round + " — a fresh hand is dealt.");
        Touch();
    }
    private void MaybeStart()
    {
        if (bids.Any(b => b == null)) return;
        phase = "play"; readyAt = DateTime.UtcNow.AddMilliseconds(180);
        Log("All bids are in. " + Name(turn) + " leads.");
    }
    private List<PlayingCard> Legal(int p)
    {
        var hand = hands[p];
        if (trick.Count > 0) { var followed = hand.Where(c => c.Suit == trick[0].Card.Suit).ToList(); return followed.Count > 0 ? followed : hand.ToList(); }
        if (!broken) { var non = hand.Where(c => c.Suit != "♠").ToList(); if (non.Count > 0) return non; }
        return hand.ToList();
    }
    private static Move Winner(IReadOnlyList<Move> cards)
    {
        string lead = cards[0].Card.Suit;
        int Power(PlayingCard c) => c.Suit == "♠" ? 100 + c.Value : c.Suit == lead ? c.Value : 0;
        return cards.MaxBy(m => Power(m.Card))!;
    }
    private PlayingCard BotCard(int p) =>
        ExpertSpades.Choose(hands[p], p, history, trick, broken, bids, taken, bags);
    private void Play(int p, PlayingCard card)
    {
        hands[p].Remove(card); trick.Add(new Move(p, card));
        if (!broken && card.Suit == "♠") { broken = true; Log("Spades are broken."); }
        readyAt = DateTime.UtcNow.AddMilliseconds(200);
        if (trick.Count == 4)
        {
            history.Add(trick.ToArray());
            winningPlayer = Winner(trick).Player; taken[winningPlayer]++;
            Log(Name(winningPlayer) + " won trick " + trickNumber + ".");
            phase = "collect"; readyAt = DateTime.UtcNow.AddMilliseconds(560);
        }
        else turn = (p + 1) % 4;
        Touch();
    }
    public void Advance()
    {
        if (DateTime.UtcNow < readyAt) return;
        if (phase == "collect")
        {
            if (trickNumber == 13) { ScoreRound(); return; }
            turn = winningPlayer; winningPlayer = -1; trick.Clear(); trickNumber++; phase = "play";
            readyAt = DateTime.UtcNow.AddMilliseconds(220); Touch(); return;
        }
        if (phase == "play" && players[turn] == null) Play(turn, BotCard(turn));
    }
    private void ScoreRound()
    {
        results = new RoundScore[2];
        for (int team = 0; team < 2; team++)
        {
            int contract = 0, tricks = 0, nil = 0;
            foreach (int p in new[] { team, team + 2 })
            {
                int bid = bids[p] ?? 0;
                tricks += taken[p];
                if (bid <= 0) { int bonus = bid == -1 ? 200 : 100; nil += taken[p] == 0 ? bonus : -bonus; }
                else contract += bid;
            }
            bool made = tricks >= contract;
            int over = made ? tricks - contract : 0;
            int totalBags = bags[team] + over;
            int penalty = totalBags / 10 * 100;
            int delta = (made ? contract * 10 + over : -contract * 10) + nil - penalty;
            bags[team] = totalBags % 10; scores[team] += delta;
            results[team] = new RoundScore(contract, tricks, made, over, nil, penalty, bags[team], delta);
        }
        trick.Clear(); winningPlayer = -1; phase = "result";
        Log("Round " + round + " complete."); Touch();
    }
}
