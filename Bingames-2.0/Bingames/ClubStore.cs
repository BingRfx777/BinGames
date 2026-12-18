using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace Bingames.Club;

public sealed record ProfileRequest(string? Name, string? Avatar);
public sealed record ChallengeRequest(string? Day, string? Kind, int[]? Answers);
public sealed class ClubException(string message, int status = 400) : Exception(message)
{
    public int Status { get; } = status;
}
public sealed class ClubProfile
{
    public string Name { get; set; } = "";
    public string Avatar { get; set; } = "♠";
    public Dictionary<string, DayResult> Days { get; set; } = new();
}
public sealed class DayResult
{
    public int? Spades { get; set; }
    public int? Words { get; set; }
    public int Points => (Spades ?? 0) + (Words ?? 0);
}
public sealed record QuizQuestion(string Prompt, string Detail, string[] Choices, int Correct);

public static class ClubQuiz
{
    public const int Questions = 5;
    public const int PointsPerAnswer = 100;
    static readonly string[] Suits = ["♠", "♥", "♣", "♦"];
    static readonly string[] Ranks = ["2","3","4","5","6","7","8","9","10","J","Q","K","A"];
    static readonly (string Word, string Clue, string[] Distractors)[] WordBank = [
        ("GARDEN","A place to grow flowers or vegetables.",["DANGER","GRANDE","RANGED"]),
        ("STREAM","A small flowing body of water.",["MASTER","TAMERS","MATERS"]),
        ("LISTEN","Pay attention to a sound.",["SILENT","ENLIST","TINSEL"]),
        ("PLANET","A large body orbiting a star.",["PLATEN","PANEL","PLANT"]),
        ("THREAD","A thin strand used in sewing.",["DEARTH","HATRED","HARDEN"]),
        ("CREDIT","Recognition for an achievement.",["DIRECT","TRICED","DICTER"]),
        ("TRIANGLE","A shape with three sides.",["INTEGRAL","RELATING","ALTERING"]),
        ("CHARTER","A document establishing an organization.",["TEACHER","CHARGER","CHARRED"]),
        ("FOREST","A large area of trees.",["FOSTER","FORTES","FROST"]),
        ("RESCUE","Save someone from danger.",["SECURE","RECUSE","CEREUS"]),
        ("POETRY","Writing arranged in verse.",["POTTERY","POET","PORTER"]),
        ("SPARK","A tiny flash of fire or light.",["PARKS","SHARK","SPARE"]),
        ("EARTH","The planet we live on.",["HEART","HATER","RATHE"]),
        ("TEACH","Help someone learn.",["CHEAT","TACHE","REACH"]),
        ("LENGTH","How long something is.",["GENTLE","LIGHT","TENTH"]),
        ("SALTER","A person or tool that adds salt.",["ALERTS","STALER","SLATER"]),
        ("ADORE","Love or admire deeply.",["OARED","RODEO","RADIO"]),
        ("SCORE","Points earned in a game.",["CORES","CROSS","ROSES"]),
        ("CAREFUL","Taking care to avoid mistakes.",["FEARFUL","EARFUL","CARELESS"]),
        ("SILVER","A shiny precious metal.",["SLIVER","LIVERS","SILVERED"]),
        ("CANDLE","A wax stick with a wick for light.",["DANCE","LANCED","CANDLED"]),
        ("ORANGE","A citrus fruit.",["ONAGER","RANGE","ORGAN"]),
        ("REACT","Respond to something.",["CRATE","TRACE","CATER"]),
        ("CATER","Provide food for an event.",["REACT","CRATE","TRACE"]),
        ("CREATE","Bring something into existence.",["CARTE","CERATE","REACT"]),
        ("DECIDE","Make a choice.",["DEICED","DECODE","DECREE"]),
        ("SPARED","Saved from harm or difficulty.",["SPREAD","DRAPES","PARSED"]),
        ("DIAMOND","A gemstone or card suit.",["DOMAIN","DOMINION","DIAMONDS"]),
        ("PLAYERS","People who take part in a game.",["PARLEYS","PARSLEY","REPLAYS"]),
        ("SPRING","The season after winter.",["STRING","SPRANG","GRINDS"])
    ];
    // Fisher-Yates over a predictable day seed. The answer key stays on the server.
    static T[] Shuffle<T>(IEnumerable<T> source, Random rng)
    {
        var a = source.ToArray();
        for (int i = a.Length - 1; i > 0; i--) { int j = rng.Next(i + 1); (a[i], a[j]) = (a[j], a[i]); }
        return a;
    }
    public static QuizQuestion[] Build(DateOnly date, string kind)
    {
        var rng = new Random(date.Year * 10000 + date.Month * 100 + date.Day + (kind == "words" ? 739 : 113));
        if (kind == "words")
        {
            return Shuffle(WordBank, rng).Take(Questions).Select(w =>
            {
                string scramble = new(Shuffle(w.Word, rng));
                if (scramble == w.Word) scramble = scramble[1..] + scramble[0];
                var options = Shuffle(w.Distractors.Append(w.Word), rng);
                return new QuizQuestion("Find the word", w.Clue + "  •  Letters: " + string.Join(" ", scramble.ToCharArray()), options, Array.IndexOf(options, w.Word));
            }).ToArray();
        }
        if (kind != "spades") throw new ClubException("Choose a daily challenge.");
        var deck = Suits.SelectMany((s, _) => Ranks.Select((rank, value) => (Suit: s, Rank: rank, Value: value + 2))).ToArray();
        var quizzes = new List<QuizQuestion>();
        for (int i = 0; i < Questions; i++)
        {
            var cards = Shuffle(deck, rng).Take(4).ToArray();
            string lead = cards[0].Suit;
            int Power((string Suit,string Rank,int Value) c) => c.Suit == "♠" ? 100 + c.Value : c.Suit == lead ? c.Value : 0;
            int winner = Enumerable.Range(0, 4).OrderByDescending(j => Power(cards[j])).First();
            string[] choices = cards.Select((c, j) => (j == 0 ? "North · " : j == 1 ? "East · " : j == 2 ? "South · " : "West · ") + c.Rank + c.Suit).ToArray();
            quizzes.Add(new QuizQuestion("Which card wins the trick?", "North led " + lead + " · Spades are trump", choices, winner));
        }
        return quizzes.ToArray();
    }
}

public sealed class ClubStore
{
    public static readonly string[] Avatars = ["♠","♥","♦","♣","♛","★","✦","✿"];
    public const string CookieName = "bingames-club";
    readonly object gate = new();
    readonly string path;
    readonly bool production;
    readonly Dictionary<string, ClubProfile> profiles;
    static readonly JsonSerializerOptions StorageJson = new() { WriteIndented = false };
    public ClubStore(IWebHostEnvironment environment)
    {
        production = !environment.IsDevelopment();
        path = Path.GetFullPath(Environment.GetEnvironmentVariable("BINGAMES_DATA_PATH") ??
            Path.Combine(environment.ContentRootPath, "App_Data", "club.json"));
        profiles = File.Exists(path)
            ? JsonSerializer.Deserialize<Dictionary<string, ClubProfile>>(File.ReadAllText(path), StorageJson) ?? new()
            : new();
    }
    static DateOnly Today => DateOnly.FromDateTime(DateTime.UtcNow);
    static DateOnly WeekStart(DateOnly day) => day.AddDays(-((int)day.DayOfWeek + 6) % 7);
    static string DayKey(DateOnly day) => day.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
    static string Hash(string token) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token)));
    static string? Key(HttpRequest request)
    {
        if (!request.Cookies.TryGetValue(CookieName, out var token) || token.Length != 64 || token.Any(c => !Uri.IsHexDigit(c))) return null;
        return Hash(token);
    }
    ClubProfile? Get(HttpRequest request) => Key(request) is string key && profiles.TryGetValue(key, out var p) ? p : null;
    void Save()
    {
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        var temp = path + "." + Guid.NewGuid().ToString("N") + ".tmp";
        try { File.WriteAllText(temp, JsonSerializer.Serialize(profiles, StorageJson)); File.Move(temp, path, true); }
        finally { if (File.Exists(temp)) File.Delete(temp); }
    }
    static string Tier(int score) => score switch { >= 20000 => "Royal Champion", >= 12000 => "Diamond", >= 8000 => "Platinum", >= 4000 => "Gold", >= 1500 => "Silver", _ => "Bronze" };
    static int Total(ClubProfile p) => p.Days.Values.Sum(d => d.Points);
    static int Weekly(ClubProfile p, string start, string end) => p.Days.Where(kv => string.CompareOrdinal(kv.Key,start) >= 0 && string.CompareOrdinal(kv.Key,end) < 0).Sum(kv => kv.Value.Points);
    object Dashboard(HttpRequest request, DateOnly day)
    {
        var player = Get(request);
        string today = DayKey(day), start = DayKey(WeekStart(day)), end = DayKey(WeekStart(day).AddDays(7));
        DayResult? result = player != null && player.Days.TryGetValue(today,out var daily) ? daily : null;
        int points = player == null ? 0 : Total(player);
        var scores = profiles.Values.Select(p => new { Profile = p, Points = Weekly(p,start,end) })
            .Where(x => x.Points > 0).OrderByDescending(x=>x.Points).ThenBy(x=>x.Profile.Name,StringComparer.OrdinalIgnoreCase).ToArray();
        object? profile = player == null ? null : new
        {
            name=player.Name, avatar=player.Avatar, points, tier=Tier(points),
            daysPlayed=player.Days.Count,
            weekPoints=Weekly(player,start,end)
        };
        int mine = player == null ? 0 : Weekly(player,start,end);
        int? myRank = mine == 0 ? null : 1+scores.Count(x=>x.Points>mine);
        var leaders = scores.Take(10).Select(x => new {
            rank=1+scores.Count(y=>y.Points>x.Points), name=x.Profile.Name, avatar=x.Profile.Avatar, points=x.Points, me=ReferenceEquals(x.Profile,player)
        }).ToArray();
        return new
        {
            day=today, weekStart=start, weekEnd=end, profile, myRank, leaders,
            daily=new[] {
                new { kind="spades", score=result?.Spades, maxPoints=ClubQuiz.Questions*ClubQuiz.PointsPerAnswer },
                new { kind="words", score=result?.Words, maxPoints=ClubQuiz.Questions*ClubQuiz.PointsPerAnswer }
            }
        };
    }
    public object State(HttpRequest request) { lock(gate) return Dashboard(request, Today); }
    public object SetProfile(HttpContext context, ProfileRequest request)
    {
        lock(gate)
        {
            var name=request.Name?.Trim();
            if (string.IsNullOrWhiteSpace(name) || name.Length<2 || name.Length>24 || name.Any(char.IsControl)) throw new ClubException("Enter a display name from 2 to 24 characters.");
            if (request.Avatar == null || !Avatars.Contains(request.Avatar)) throw new ClubException("Choose an avatar.");
            var key=Key(context.Request);
            if (key != null && profiles.TryGetValue(key,out var existing))
            {
                var oldName=existing.Name;var oldAvatar=existing.Avatar;
                existing.Name=name;existing.Avatar=request.Avatar;
                try { Save(); } catch { existing.Name=oldName;existing.Avatar=oldAvatar;throw; }
            }
            else
            {
                if(profiles.Count>=10000) throw new ClubException("The club is full. Try again later.",503);
                var token=Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
                key=Hash(token);
                profiles[key]=new ClubProfile { Name=name, Avatar=request.Avatar };
                try { Save(); } catch { profiles.Remove(key);throw; }
                context.Response.Cookies.Append(CookieName,token,new CookieOptions {
                    HttpOnly=true, Secure=context.Request.IsHttps || production, SameSite=SameSiteMode.Lax, Path="/", MaxAge=TimeSpan.FromDays(180), IsEssential=true
                });
                // The new cookie is available on the next same-origin request.
                return new { created=true };
            }
            return new { created=false };
        }
    }
    public object GetQuiz(HttpRequest request,string kind)
    {
        lock(gate)
        {
            var day=Today;
            if (kind is not ("spades" or "words")) throw new ClubException("Challenge not found.",404);
            var questions=ClubQuiz.Build(day,kind).Select(q=>new { q.Prompt,q.Detail,q.Choices }).ToArray();
            var player=Get(request);
            int? done=null;
            if (player != null && player.Days.TryGetValue(DayKey(day),out var result)) done=kind=="spades"?result.Spades:result.Words;
            return new { day=DayKey(day),kind,questions,maxPoints=ClubQuiz.Questions*ClubQuiz.PointsPerAnswer,completed=done };
        }
    }
    public object Submit(HttpRequest request,ChallengeRequest submission)
    {
        lock(gate)
        {
            var day=Today;string key=DayKey(day);
            var player=Get(request) ?? throw new ClubException("Create a player profile before submitting a challenge.",401);
            if(submission.Day!=key)throw new ClubException("A new daily challenge is available. Please start again.",409);
            if(submission.Kind is not ("spades" or "words"))throw new ClubException("Choose a valid challenge.");
            var answers=submission.Answers;
            if(answers==null || answers.Length!=ClubQuiz.Questions || answers.Any(a=>a<0||a>3))throw new ClubException("Answer all five questions.");
            var quiz=ClubQuiz.Build(day,submission.Kind);
            var score=quiz.Select((q,i)=>q.Correct==answers[i]?ClubQuiz.PointsPerAnswer:0).Sum();
            bool existed=player.Days.TryGetValue(key,out var result);
            result ??=new DayResult();
            if((submission.Kind=="spades"?result.Spades:result.Words)!=null)throw new ClubException("You already completed this challenge today.",409);
            if(submission.Kind=="spades")result.Spades=score;else result.Words=score;
            player.Days[key]=result;
            try { Save(); } catch {
                if(!existed)player.Days.Remove(key);else if(submission.Kind=="spades")result.Spades=null;else result.Words=null;
                throw;
            }
            return new {
                score, maxPoints=ClubQuiz.Questions*ClubQuiz.PointsPerAnswer,
                correct=quiz.Select((q,i)=>q.Correct==answers[i]).ToArray(),
                answerKey=quiz.Select(q=>q.Choices[q.Correct]).ToArray(),
                dashboard=Dashboard(request,day)
            };
        }
    }
    public object DeleteProfile(HttpContext context)
    {
        lock(gate)
        {
            var key=Key(context.Request);
            if(key!=null && profiles.Remove(key,out var profile)) {
                try { Save(); } catch { profiles[key]=profile;throw; }
            }
            context.Response.Cookies.Delete(CookieName,new CookieOptions { Path="/",SameSite=SameSiteMode.Lax,Secure=context.Request.IsHttps || production,HttpOnly=true });
            return new { deleted=true };
        }
    }
}
