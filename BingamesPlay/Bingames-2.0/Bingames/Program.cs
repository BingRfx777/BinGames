using Bingames.Words;
using Bingames.Club;

// Bingames hosts the lobby, three games, and independent in-memory multiplayer services.
var builder = WebApplication.CreateBuilder(args);
builder.Services.AddSingleton<RoomStore>();
builder.Services.AddSingleton<ClubStore>();
builder.WebHost.ConfigureKestrel(options => options.Limits.MaxRequestBodySize = 64 * 1024);
var app = builder.Build();
app.UseDefaultFiles();
app.UseStaticFiles();

app.MapGet("/api/rooms/open", (RoomStore store) =>
    GameApi.Run(() => store.OpenTables()));
app.MapPost("/api/rooms/create", (RoomRequest request, RoomStore store) =>
    GameApi.Run(() => store.Create(request.Name)));
app.MapPost("/api/rooms/{code}/join", (string code, RoomRequest request, RoomStore store) =>
    GameApi.Run(() => store.Join(code, request.Name)));
app.MapGet("/api/rooms/{code}/state", (string code, HttpRequest http, RoomStore store) =>
    GameApi.Run(() => store.State(code, GameApi.Token(http))));
app.MapPost("/api/rooms/{code}/{action}", (string code, string action, RoomRequest request,
    HttpRequest http, RoomStore store) =>
    GameApi.Run(() => store.Act(code, GameApi.Token(http), action, request)));
// BingWords uses its own routes and dictionary directory.
var rooms = new RoomService(Path.Combine(app.Environment.WebRootPath, "words"));
app.MapGet("/api/words/rooms", (HttpResponse response) =>
{
    response.Headers["Cache-Control"] = "no-store";
    return rooms.ListOpenTables();
});
app.MapPost("/api/words/rooms", (RoomName request) => rooms.Create(request));
app.MapPost("/api/words/rooms/{roomId}/join", (string roomId, RoomName request) => rooms.Join(roomId, request));
app.MapGet("/api/words/rooms/{roomId}", (string roomId, HttpRequest request, HttpResponse response) =>
{
    response.Headers["Cache-Control"] = "no-store";
    return rooms.Get(roomId, request);
});
app.MapPost("/api/words/rooms/{roomId}/turn", (string roomId, OnlineTurn turn, HttpRequest request) => rooms.Turn(roomId, turn, request));
app.MapPost("/api/words/rooms/{roomId}/leave", (string roomId, HttpRequest request) => rooms.Leave(roomId, request));

// Anonymous device profiles, daily challenges and weekly skill-based competition.
app.MapGet("/api/club", (HttpContext ctx, ClubStore club) =>
    ClubApi.Run(ctx, () => club.State(ctx.Request)));
app.MapPost("/api/club/profile", (HttpContext ctx, ProfileRequest request, ClubStore club) =>
    ClubApi.Run(ctx, () => club.SetProfile(ctx,request)));
app.MapDelete("/api/club/profile", (HttpContext ctx, ClubStore club) =>
    ClubApi.Run(ctx, () => club.DeleteProfile(ctx)));
app.MapGet("/api/club/challenge/{kind}", (HttpContext ctx,string kind, ClubStore club) =>
    ClubApi.Run(ctx, () => club.GetQuiz(ctx.Request,kind)));
app.MapPost("/api/club/submit", (HttpContext ctx,ChallengeRequest request, ClubStore club) =>
    ClubApi.Run(ctx, () => club.Submit(ctx.Request,request)));
app.Run();

record RoomRequest(string? Name = null, int? Bid = null, string? CardId = null);
static class GameApi
{
    public static string Token(HttpRequest http) => http.Headers["X-Room-Token"].ToString();
    public static IResult Run(Func<object> action)
    {
        try { return Results.Json(action()); }
        catch (RoomError e) { return Results.Json(new { error = e.Message }, statusCode: e.Status); }
    }
}

static class ClubApi
{
    public static IResult Run(HttpContext ctx,Func<object> action)
    {
        ctx.Response.Headers["Cache-Control"]="no-store";
        try { return Results.Json(action()); }
        catch (ClubException e) { return Results.Json(new { error=e.Message },statusCode:e.Status); }
        catch (IOException) { return Results.Json(new { error="Club storage is unavailable. Please try again." },statusCode:503); }
        catch (UnauthorizedAccessException) { return Results.Json(new { error="Club storage is unavailable. Please try again." },statusCode:503); }
    }
}
