using System.Collections.Concurrent;
using System.Security.Cryptography;
using System.Text.Json;

namespace Bingames.Words;

public sealed record RoomName(string? Name, string? TableType = null);
public sealed record OnlineTile(int I, string? Letter);
public sealed record OnlineTurn(long Revision, string? Kind, OnlineTile[]? Placements, int[]? Indices);
public sealed record PlayedWord(string Player, string Word, int Score);
public sealed record OpenTable(string RoomId, string HostName, string TableType);
public sealed class RoomService
{
    private readonly ConcurrentDictionary<string, OnlineRoom> rooms = new();
    private readonly object creationGate = new();
    private readonly GameRules rules;
    public RoomService(string webRoot)
    {
        rules = GameRules.Load(webRoot);
    }
    private static string? CleanName(string? name)
    {
        name = name?.Trim();
        return name is { Length: >= 1 and <= 24 } && !name.Any(char.IsControl) ? name : null;
    }
    private static string MakeRoomId() => Guid.NewGuid().ToString("N");
    private static IResult Error(string message, int status = 400) => Results.Json(new { error = message }, statusCode: status);
    private OnlineRoom? Find(string roomId) => rooms.TryGetValue(roomId.Trim().ToLowerInvariant(), out var room) ? room : null;
    private static string Token(HttpRequest request)
    {
        string auth = request.Headers["Authorization"].ToString();
        return auth.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase) ? auth[7..] : "";
    }
    public IResult ListOpenTables()
    {
        var tables = new List<OpenTable>();
        foreach (var room in rooms.Values)
        {
            lock (room.Gate)
            {
                if (!room.Closed && room.Players[1] is null && room.HostAvailable)
                    tables.Add(new OpenTable(room.RoomId, room.Players[0]!.Name, room.TableType));
            }
        }
        return Results.Json(new { tables });
    }
    public IResult Create(RoomName request)
    {
        string? name = CleanName(request.Name);
        if (name is null) return Error("Enter a player name, 1–24 characters.");
        string tableType = request.TableType ?? "classic";
        if (!rules.Tables.ContainsKey(tableType)) return Error("Choose an available table type.");
        lock (creationGate)
        {
            foreach (var pair in rooms)
            {
                lock (pair.Value.Gate)
                    if (DateTime.UtcNow - pair.Value.LastSeen > TimeSpan.FromHours(12))
                        rooms.TryRemove(pair.Key, out _);
            }
            if (rooms.Count >= 500) return Error("The server has too many active rooms. Try again later.", 503);
            string roomId;
            do { roomId = MakeRoomId(); } while (rooms.ContainsKey(roomId));
            var room = new OnlineRoom(roomId, name, rules, tableType);
            rooms[roomId] = room;
            return Results.Json(new { roomId, token = room.Players[0]!.Token, playerIndex = 0, snapshot = room.Snapshot(0) }, statusCode: 201);
        }
    }
    public IResult Join(string roomId, RoomName request)
    {
        string? name = CleanName(request.Name);
        if (name is null) return Error("Enter a player name, 1–24 characters.");
        var room = Find(roomId);
        if (room is null) return Error("This table is no longer available. Refresh the lobby.", 404);
        lock (room.Gate)
        {
            if (room.Expired) return Error("This room has expired.", 404);
            if (room.Closed || room.Players[1] is not null || !room.HostAvailable) return Error("This table is no longer available. Refresh the lobby.", 409);
            room.Players[1] = new OnlinePlayer(name);
            room.Refill(room.Players[1]!);
            room.Revision++;
            room.LastMessage = name + " joined. The match is ready.";
            room.Touch();
            return Results.Json(new { roomId = room.RoomId, token = room.Players[1]!.Token, playerIndex = 1, snapshot = room.Snapshot(1) });
        }
    }
    public IResult Get(string roomId, HttpRequest request)
    {
        var room = Find(roomId);
        if (room is null) return Error("This room is no longer available.", 404);
        lock (room.Gate)
        {
            if (room.Expired) return Error("This room has expired.", 404);
            int actor = room.Authorize(Token(request));
            if (actor < 0) return Error("Your room session is invalid.", 401);
            room.Touch();
            return Results.Json(room.Snapshot(actor));
        }
    }
    public IResult Turn(string roomId, OnlineTurn move, HttpRequest request)
    {
        var room = Find(roomId);
        if (room is null) return Error("This room is no longer available.", 404);
        lock (room.Gate)
        {
            if (room.Expired) return Error("This room has expired.", 404);
            int actor = room.Authorize(Token(request));
            if (actor < 0) return Error("Your room session is invalid.", 401);
            room.Touch();
            if (room.Closed || room.Over) return Error("This match is over.", 409);
            if (room.Players[1] is null) return Error("Wait for a second player.", 409);
            if (room.Current != actor) return Error("It is not your turn.", 409);
            if (room.Revision != move.Revision) return Error("The room changed. Please try again.", 409);
            string? error = room.Apply(move, rules);
            if (error is not null) return Error(error);
            room.Revision++;
            return Results.Json(room.Snapshot(actor));
        }
    }
    public IResult Leave(string roomId, HttpRequest request)
    {
        var room = Find(roomId);
        if (room is null) return Error("Room not found.", 404);
        lock (room.Gate)
        {
            int actor = room.Authorize(Token(request));
            if (actor < 0) return Error("Your room session is invalid.", 401);
            if (!room.Closed)
            {
                room.LastMessage = room.Players[actor]!.Name + " left the room.";
                room.Closed = true;
                room.Over = true;
                room.Revision++;
            }
            room.Touch();
            return Results.Json(room.Snapshot(actor));
        }
    }
}

public sealed class OnlinePlayer(string name)
{
    public string Name { get; } = name;
    public string Token { get; } = Convert.ToHexString(RandomNumberGenerator.GetBytes(24));
    public List<string> Rack { get; set; } = new();
    public int Score { get; set; }
}

public sealed class OnlineRoom
{
    public object Gate { get; } = new();
    public string RoomId { get; }
    public string TableType { get; }
    private readonly TableRule tableRule;
    public OnlinePlayer?[] Players { get; } = new OnlinePlayer?[2];
    public List<string> Bag { get; }
    public string?[] Board { get; }
    public List<PlayedWord> History { get; } = new();
    public long Revision { get; set; } = 1;
    public int Current { get; private set; }
    public int Turns { get; private set; }
    public int Quiet { get; private set; }
    public int Words { get; private set; }
    public int Best { get; private set; }
    public bool Over { get; set; }
    public bool Closed { get; set; }
    public DateTime LastSeen { get; private set; } = DateTime.UtcNow;
    public bool Expired => DateTime.UtcNow - LastSeen > TimeSpan.FromHours(12);
    public bool HostAvailable => DateTime.UtcNow - LastSeen <= TimeSpan.FromMinutes(2);
    public string LastMessage { get; set; } = "Waiting for a second player.";
    public OnlineRoom(string roomId, string name, GameRules rules, string tableType)
    {
        RoomId = roomId;
        TableType = tableType;
        tableRule = rules.Tables[tableType];
        Board = new string?[tableRule.Size * tableRule.Size];
        Bag = rules.Letters.SelectMany(entry => Enumerable.Repeat(entry.Key, entry.Value[0])).ToList();
        Shuffle(Bag);
        if (Bag.Count > tableRule.BagLimit) Bag.RemoveRange(tableRule.BagLimit, Bag.Count - tableRule.BagLimit);
        Players[0] = new OnlinePlayer(name);
        Refill(Players[0]!);
    }
    public void Touch() => LastSeen = DateTime.UtcNow;
    public int Authorize(string token)
    {
        if (token.Length != 48) return -1;
        for (int i = 0; i < Players.Length; i++)
            if (Players[i]?.Token == token) return i;
        return -1;
    }
    private static void Shuffle(List<string> values)
    {
        for (int i = values.Count - 1; i > 0; i--)
        {
            int j = RandomNumberGenerator.GetInt32(i + 1);
            (values[i], values[j]) = (values[j], values[i]);
        }
    }
    public void Refill(OnlinePlayer player)
    {
        while (player.Rack.Count < 7 && Bag.Count > 0)
        {
            player.Rack.Add(Bag[^1]);
            Bag.RemoveAt(Bag.Count - 1);
        }
    }
    public object Snapshot(int actor) => new
    {
        roomId = RoomId, playerIndex = actor, revision = Revision, ready = Players[1] is not null,
        closed = Closed, lastMessage = LastMessage,
        state = new
        {
            mode = "online", tableType = TableType, bagCount = Bag.Count, board = Board.ToArray(), current = Current,
            players = Players.Select((p, i) => new
            {
                name = p?.Name ?? "Waiting for player",
                score = p?.Score ?? 0,
                rackCount = p?.Rack.Count ?? 0,
                rack = i == actor ? p?.Rack.ToArray() ?? Array.Empty<string>() : Array.Empty<string>()
            }).ToArray(),
            history = History.ToArray(), turns = Turns, quiet = Quiet, over = Over, words = Words, best = Best
        }
    };
    private void EndTurn()
    {
        if (Quiet >= tableRule.QuietLimit || (Bag.Count == 0 && Players.Any(p => p?.Rack.Count == 0)))
        {
            Over = true;
            LastMessage += " Match complete.";
        }
        else Current = 1 - Current;
    }
    private void Record(string word, int score)
    {
        History.Insert(0, new PlayedWord(Players[Current]!.Name, word, score));
        if (History.Count > 60) History.RemoveAt(History.Count - 1);
        Turns++;
    }
    public string? Apply(OnlineTurn move, GameRules rules)
    {
        var player = Players[Current]!;
        switch (move.Kind)
        {
            case "play":
            {
                var placements = move.Placements ?? Array.Empty<OnlineTile>();
                if (placements.Length is < 1 or > 7) return "Place between one and seven letters.";
                var rack = new List<string>(player.Rack);
                foreach (var tile in placements)
                    if (tile is null || tile.Letter is null || !rack.Remove(tile.Letter)) return "That tile is not in your rack.";
                var result = rules.Assess(Board, placements, tableRule);
                if (!result.Ok) return result.Message;
                foreach (var tile in placements) Board[tile.I] = tile.Letter;
                player.Rack = rack;
                player.Score += result.Score;
                Words += result.Words.Length;
                Best = Math.Max(Best, result.Score);
                Refill(player);
                Quiet = 0;
                string words = string.Join(" + ", result.Words);
                Record(words, result.Score);
                LastMessage = player.Name + " played " + words + " for " + result.Score + " points.";
                EndTurn();
                return null;
            }
            case "pass":
                Quiet++;
                Record("Pass", 0);
                LastMessage = player.Name + " passed.";
                EndTurn();
                return null;
            case "swap":
            {
                var indices = move.Indices ?? Array.Empty<int>();
                if (indices.Length is < 1 or > 7 || indices.Distinct().Count() != indices.Length ||
                    indices.Any(i => i < 0 || i >= player.Rack.Count) || Bag.Count < indices.Length)
                    return "Choose valid tiles and make sure enough tiles remain in the bag.";
                var removed = indices.Select(i => player.Rack[i]).ToArray();
                foreach (int i in indices.OrderByDescending(i => i)) player.Rack.RemoveAt(i);
                Refill(player);
                Bag.AddRange(removed);
                Shuffle(Bag);
                Quiet++;
                Record("Swapped " + removed.Length + " tile(s)", 0);
                LastMessage = player.Name + " swapped " + removed.Length + " tile(s).";
                EndTurn();
                return null;
            }
            case "shuffle":
                Shuffle(player.Rack);
                return null;
            default:
                return "Unknown move.";
        }
    }
}

public sealed class TableRule
{
    public string Label { get; set; } = "";
    public string Description { get; set; } = "";
    public int Size { get; set; }
    public int Mid { get; set; }
    public int BagLimit { get; set; }
    public int QuietLimit { get; set; }
    public int FullRackBonus { get; set; }
    public string[] Premium { get; set; } = Array.Empty<string>();
}
public sealed class GameRules
{
    public int Size { get; set; }
    public int Mid { get; set; }
    public Dictionary<string, int[]> Letters { get; set; } = new();
    public string[] Premium { get; set; } = Array.Empty<string>();
    public Dictionary<string, TableRule> Tables { get; set; } = new(StringComparer.Ordinal);
    private HashSet<string> dictionary = new(StringComparer.Ordinal);
    public static GameRules Load(string webRoot)
    {
        var rules = JsonSerializer.Deserialize<GameRules>(File.ReadAllText(Path.Combine(webRoot, "game-rules.json")), new JsonSerializerOptions(JsonSerializerDefaults.Web))!;
        var wordFile = File.ReadAllText(Path.Combine(webRoot, "words.js"));
        int start = wordFile.IndexOf('['), end = wordFile.LastIndexOf(']');
        var words = JsonSerializer.Deserialize<string[]>(wordFile[start..(end + 1)])!;
        rules.dictionary = new HashSet<string>(words, StringComparer.Ordinal);
        if (rules.Size < 1 || rules.Premium.Length != rules.Size * rules.Size || rules.Letters.Count != 26 || words.Length < 1 || !rules.Tables.ContainsKey("classic") || rules.Tables.Values.Any(t => t.Size < 3 || t.Mid != t.Size / 2 || t.Premium.Length != t.Size * t.Size || t.BagLimit < 14 || t.QuietLimit < 1))
            throw new InvalidOperationException("Invalid game rules or dictionary.");
        return rules;
    }
    public sealed record MoveResult(bool Ok, string Message, int Score, string[] Words);
    private static MoveResult Invalid(string message) => new(false, message, 0, Array.Empty<string>());
    public MoveResult Assess(string?[] board, OnlineTile[] tiles, TableRule tableRule)
    {
        int size = tableRule.Size, mid = tableRule.Mid;
        int Key(int r, int c) => r * size + c;
        int Row(int i) => i / size;
        int Col(int i) => i % size;
        bool Inside(int r, int c) => r >= 0 && c >= 0 && r < size && c < size;
        List<int> Contiguous(string?[] b, int r, int c, int dr, int dc)
        {
            while (Inside(r - dr, c - dc) && b[Key(r - dr, c - dc)] is not null) { r -= dr; c -= dc; }
            var cells = new List<int>();
            while (Inside(r,c) && b[Key(r,c)] is not null) { cells.Add(Key(r,c)); r += dr; c += dc; }
            return cells;
        }
        if (board.Length != size * size) return Invalid("Board size does not match the selected game.");

        if (tiles.Length is < 1 or > 7) return Invalid("Place between one and seven letters.");
        var combined = board.ToArray();
        var used = new HashSet<int>();
        foreach (var t in tiles)
        {
            if (t is null || t.I < 0 || t.I >= size * size || !used.Add(t.I) || board[t.I] is not null ||
                t.Letter is null || !Letters.ContainsKey(t.Letter)) return Invalid("Each new tile must occupy an empty square.");
            combined[t.I] = t.Letter;
        }
        bool sameRow = tiles.All(t => Row(t.I) == Row(tiles[0].I));
        bool sameCol = tiles.All(t => Col(t.I) == Col(tiles[0].I));
        if (!sameRow && !sameCol) return Invalid("Place your letters in one row or column.");
        bool opening = board.All(l => l is null);
        if (opening && !used.Contains(Key(mid, mid))) return Invalid("The first word must cross the center star.");
        var neighbors = new (int dr, int dc)[] { (1, 0), (-1, 0), (0, 1), (0, -1) };
        if (!opening && !tiles.Any(t => neighbors.Any(n => Inside(Row(t.I) + n.dr, Col(t.I) + n.dc) &&
            board[Key(Row(t.I) + n.dr, Col(t.I) + n.dc)] is not null))) return Invalid("Connect your new letters to a word on the board.");
        int dr = sameRow ? 0 : 1, dc = sameRow ? 1 : 0;
        if (tiles.Length == 1 && Contiguous(combined, Row(tiles[0].I), Col(tiles[0].I), 1, 0).Count >
            Contiguous(combined, Row(tiles[0].I), Col(tiles[0].I), 0, 1).Count) { dr = 1; dc = 0; }
        var main = Contiguous(combined, Row(tiles[0].I), Col(tiles[0].I), dr, dc);
        if (!tiles.All(t => main.Contains(t.I))) return Invalid("There cannot be gaps between letters in your word.");
        var wordCells = new List<List<int>>();
        if (main.Count > 1) wordCells.Add(main);
        foreach (var t in tiles)
        {
            var cross = Contiguous(combined, Row(t.I), Col(t.I), dc, dr);
            if (cross.Count > 1) wordCells.Add(cross);
        }
        if (wordCells.Count == 0) return Invalid("Words must have at least two letters.");
        int total = 0;
        var words = new List<string>();
        foreach (var cells in wordCells)
        {
            string word = string.Concat(cells.Select(i => combined[i]));
            if (!dictionary.Contains(word)) return Invalid(word + " is not in the game dictionary.");
            int subtotal = 0, mult = 1;
            foreach (int i in cells)
            {
                int v = Letters[combined[i]!][1];
                if (used.Contains(i))
                {
                    switch (tableRule.Premium[i])
                    {
                        case "dl": v *= 2; break;
                        case "tl": v *= 3; break;
                        case "dw": mult *= 2; break;
                        case "tw": mult *= 3; break;
                    }
                }
                subtotal += v;
            }
            total += subtotal * mult;
            words.Add(word);
        }
        if (tiles.Length == 7) total += tableRule.FullRackBonus;
        return new MoveResult(true, "", total, words.ToArray());
    }
}
