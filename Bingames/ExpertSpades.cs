// Server-side Expert Spades. This class receives one real hand and public
// observations; it never receives another player's actual hidden cards.
static class ExpertSpades
{
    private static readonly string[] Suits = ["♠", "♥", "♣", "♦"];
    private static readonly string[] Ranks = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"];
    private static readonly PlayingCard[] Deck = Suits.SelectMany(s => Ranks.Select((r, n) => new PlayingCard(s, r, n + 2))).ToArray();
    private const int Samples = 10, BidSamples = 24;
    private sealed record Unknown(PlayingCard Card, int[] Allowed);
    private sealed record Model(int Player, List<PlayingCard> Own, int[] Counts, List<Unknown> Unknowns);

    private static int CardPower(PlayingCard c) => c.Value + (c.Suit == "♠" ? 20 : 0);
    private static int Power(PlayingCard c, string lead) => c.Suit == "♠" ? 100 + c.Value : c.Suit == lead ? c.Value : 0;
    private static Move Win(IReadOnlyList<Move> trick) => trick.MaxBy(m => Power(m.Card, trick[0].Card.Suit))!;
    private static bool Nil(int bid) => bid <= 0;
    private static int Normal(int bid) => Math.Max(0, bid);

    private static Model? Observe(List<PlayingCard> own, int p, IReadOnlyList<Move[]> history, IReadOnlyList<Move> trick)
    {
        int[] counts = [13, 13, 13, 13];
        var voids = Enumerable.Range(0, 4).Select(_ => new HashSet<string>()).ToArray();
        var known = new HashSet<string>();
        bool broken = false;
        foreach (var moves in history.Cast<IReadOnlyList<Move>>().Append(trick))
        {
            if (moves.Count == 0) continue;
            string lead = moves[0].Card.Suit;
            if (lead == "♠" && !broken)
                foreach (string suit in Suits.Where(s => s != "♠")) voids[moves[0].Player].Add(suit);
            foreach (var move in moves)
            {
                if (!known.Add(move.Card.Id) || counts[move.Player] <= 0) return null;
                counts[move.Player]--;
                if (move.Card.Suit != lead) voids[move.Player].Add(lead);
                if (move.Card.Suit == "♠") broken = true;
            }
        }
        if (counts[p] != own.Count || own.Any(c => known.Contains(c.Id))) return null;
        foreach (var c in own) known.Add(c.Id);
        var unseen = Deck.Where(c => !known.Contains(c.Id)).ToList();
        if (unseen.Count != counts.Sum() - own.Count) return null;
        var rows = unseen.Select(c => new Unknown(c, Enumerable.Range(0, 4).Where(i => i != p && !voids[i].Contains(c.Suit)).ToArray())).ToList();
        if (rows.Any(r => r.Allowed.Length == 0)) return null;
        return new Model(p, own, counts, rows);
    }

    private static T[] Shuffle<T>(IEnumerable<T> source)
    {
        var a = source.ToArray();
        for (int i = a.Length - 1; i > 0; i--)
        {
            int j = Random.Shared.Next(i + 1);
            (a[i], a[j]) = (a[j], a[i]);
        }
        return a;
    }

    private static List<PlayingCard>[]? Sample(Model? model)
    {
        if (model == null) return null;
        for (int attempt = 0; attempt < 18; attempt++)
        {
            var remaining = model.Counts.ToArray(); remaining[model.Player] = 0;
            var hands = Enumerable.Range(0, 4).Select(_ => new List<PlayingCard>()).ToArray();
            hands[model.Player].AddRange(model.Own);
            bool failed = false;
            foreach (var row in Shuffle(model.Unknowns).OrderBy(r => r.Allowed.Length))
            {
                var available = row.Allowed.Where(i => remaining[i] > 0).ToArray();
                if (available.Length == 0) { failed = true; break; }
                int k = Random.Shared.Next(available.Sum(i => remaining[i])), seat = available[^1];
                foreach (int i in available) { k -= remaining[i]; if (k < 0) { seat = i; break; } }
                hands[seat].Add(row.Card); remaining[seat]--;
            }
            if (!failed && remaining.All(n => n == 0)) return hands;
        }
        return null;
    }

    private static List<PlayingCard> Legal(List<PlayingCard> hand, IReadOnlyList<Move> trick, bool broken)
    {
        if (trick.Count > 0)
        {
            var follow = hand.Where(c => c.Suit == trick[0].Card.Suit).ToList();
            if (follow.Count > 0) return follow;
        }
        else if (!broken)
        {
            var non = hand.Where(c => c.Suit != "♠").ToList();
            if (non.Count > 0) return non;
        }
        return hand;
    }
    private static PlayingCard Low(IEnumerable<PlayingCard> cards) => cards.MinBy(CardPower)!;
    private static PlayingCard High(IEnumerable<PlayingCard> cards) => cards.MaxBy(CardPower)!;

    private static PlayingCard Policy(List<PlayingCard> hand, int p, IReadOnlyList<Move> trick, bool broken,
        int[] bids, int[] taken, bool maximise = false)
    {
        var legal = Legal(hand, trick, broken);
        if (legal.Count == 1) return legal[0];
        int partner = (p + 2) % 4;
        bool ownNil = Nil(bids[p]) && taken[p] == 0, partnerNil = Nil(bids[partner]) && taken[partner] == 0;
        int need = maximise ? 13 : Normal(bids[p]) + Normal(bids[partner]) - taken[p] - taken[partner];
        if (trick.Count == 0)
        {
            if (ownNil || need <= 0)
                return legal.MinBy(c => c.Value + (c.Suit == "♠" ? 9 : 0) + hand.Count(x => x.Suit == c.Suit) * .45)!;
            var aces = legal.Where(c => c.Suit != "♠" && c.Value == 14).ToList();
            if (aces.Count > 0) return aces[0];
            var trump = legal.Where(c => c.Suit == "♠").ToList();
            if (trump.Count >= 3 && High(trump).Value >= 12) return High(trump);
            return legal.MaxBy(c => c.Value + Math.Max(0, 3 - hand.Count(x => x.Suit == c.Suit)) * .8 - (c.Suit == "♠" ? 2 : 0))!;
        }
        string lead = trick[0].Card.Suit;
        var cur = Win(trick); int current = Power(cur.Card, lead);
        var win = legal.Where(c => Power(c, lead) > current).ToList();
        var lose = legal.Where(c => Power(c, lead) <= current).ToList();
        if (ownNil) return lose.Count > 0 ? High(lose) : Low(legal);
        if (partnerNil && cur.Player == partner && win.Count > 0) return Low(win);
        if (cur.Player == partner && !partnerNil) return need <= 0 && lose.Count > 0 ? High(lose) : Low(legal);
        if (need <= 0) return lose.Count > 0 ? High(lose) : Low(legal);
        if (win.Count == 0) return Low(legal);
        if (trick.Count == 3) return Low(win);
        var high = High(win); var low = Low(win);
        return high.Value >= 12 && high.Suit == low.Suit && low.Value < 10 ? high : low;
    }

    private static int[]? PlayOut(List<PlayingCard>[] hands, int turn, IReadOnlyList<Move> trick, bool broken,
        int[] bids, int[] taken, PlayingCard? forced = null, bool maximise = false)
    {
        var h = hands.Select(x => x.ToList()).ToArray(); var t = taken.ToArray(); var moves = trick.ToList();
        int p = turn, left = h.Sum(x => x.Count);
        bool first = true;
        while (left > 0)
        {
            if (h[p].Count == 0) return null;
            var card = first && forced != null ? forced : Policy(h[p], p, moves, broken, bids, t, maximise);
            first = false;
            int at = h[p].FindIndex(x => x.Id == card.Id);
            if (at < 0) return null;
            h[p].RemoveAt(at); left--; moves.Add(new Move(p, card));
            if (card.Suit == "♠") broken = true;
            if (moves.Count == 4) { p = Win(moves).Player; t[p]++; moves.Clear(); }
            else p = (p + 1) % 4;
        }
        return moves.Count == 0 ? t : null;
    }

    private static int TeamDelta(int[] bids, int[] taken, int oldBags, int team)
    {
        int contract = 0, tricks = 0, nil = 0;
        foreach (int p in new[] { team, team + 2 })
        {
            tricks += taken[p];
            if (Nil(bids[p])) nil += (taken[p] == 0 ? 1 : -1) * (bids[p] == -1 ? 200 : 100);
            else contract += bids[p];
        }
        bool made = tricks >= contract; int over = made ? tricks - contract : 0;
        return (made ? contract * 10 + over : -contract * 10) + nil - ((oldBags + over) / 10) * 100;
    }

    public static PlayingCard Choose(List<PlayingCard> own, int p, IReadOnlyList<Move[]> history,
        IReadOnlyList<Move> trick, bool broken, int?[] roomBids, int[] taken, int[] bags)
    {
        var legal = Legal(own, trick, broken);
        if (legal.Count == 1) return legal[0];
        var bids = roomBids.Select(b => b ?? 1).ToArray();
        var model = Observe(own, p, history, trick);
        var worlds = new List<List<PlayingCard>[]>();
        for (int i = 0; i < Samples; i++) { var h = Sample(model); if (h != null) worlds.Add(h); }
        if (worlds.Count == 0) return Policy(own, p, trick, broken, bids, taken);
        int team = p % 2;
        PlayingCard best = legal[0]; double high = double.NegativeInfinity;
        foreach (var card in legal)
        {
            double total = 0; int count = 0;
            foreach (var hands in worlds)
            {
                var end = PlayOut(hands, p, trick, broken, bids, taken, card);
                if (end == null) continue;
                total += TeamDelta(bids, end, bags[team], team) - TeamDelta(bids, end, bags[1-team], 1-team);
                count++;
            }
            double value = count > 0 ? total / count - CardPower(card) * .0001 : double.NegativeInfinity;
            if (value > high) { high = value; best = card; }
        }
        return best;
    }

    private static int SimpleBid(List<PlayingCard> hand)
    {
        double value = 0;
        foreach (string suit in Suits)
        {
            var cards = hand.Where(c => c.Suit == suit).ToList();
            if (suit == "♠") value += cards.Count(c => c.Value >= 11) + Math.Max(0, cards.Count - 3) * .65 + (cards.Any(c => c.Value == 10) ? .3 : 0);
            else
            {
                if (cards.Any(c => c.Value == 14)) value++;
                if (cards.Count >= 2 && cards.Any(c => c.Value == 13)) value += .65;
                if (cards.Count >= 3 && cards.Any(c => c.Value == 12)) value += .25;
                if (cards.Count == 0 && hand.Count(c => c.Suit == "♠") >= 2) value += .4;
            }
        }
        return Math.Clamp((int)Math.Round(value, MidpointRounding.AwayFromZero), 1, 8);
    }

    public static int Estimate(List<PlayingCard> own, int p, int leader)
    {
        var model = Observe(own, p, Array.Empty<Move[]>(), Array.Empty<Move>());
        var forecasts = new List<(List<PlayingCard>[] Hands, int[] Bids, int[] Won)>();
        for (int i = 0; i < BidSamples; i++)
        {
            var h = Sample(model);
            if (h == null) continue;
            var bids = h.Select(SimpleBid).ToArray();
            var won = PlayOut(h, leader, Array.Empty<Move>(), false, bids, new int[4], maximise: true);
            if (won != null) forecasts.Add((h, bids, won));
        }
        if (forecasts.Count == 0) return SimpleBid(own);
        int best = 1; double high = double.NegativeInfinity;
        for (int b = 1; b <= Math.Min(13, SimpleBid(own) + 3); b++)
        {
            double value = forecasts.Average(f =>
            {
                int wins = f.Won[p], over = Math.Max(0, wins - b);
                return (wins >= b ? 10 * b + over : -10 * b) - over * 1.7;
            });
            if (value > high) { high = value; best = b; }
        }
        var trumps = own.Where(c => c.Suit == "♠").ToList();
        bool safeNil = trumps.Count <= 3 && trumps.All(c => c.Value <= 11) && own.All(c => c.Value != 14) && own.Count(c => c.Value >= 12) <= 2;
        if (safeNil)
        {
            int successes = 0;
            foreach (var f in forecasts)
            {
                var bids = f.Bids.ToArray(); bids[p] = 0;
                var won = PlayOut(f.Hands, leader, Array.Empty<Move>(), false, bids, new int[4]);
                if (won != null && won[p] == 0) successes++;
            }
            double probability = (double)successes / forecasts.Count;
            if (probability >= .8 && 200 * probability - 100 > high) return 0;
        }
        return best;
    }
}
