// BingSpades: static pages and an authoritative in-memory multiplayer room server.
var builder = WebApplication.CreateBuilder(args);
builder.Services.AddSingleton<RoomStore>();
var app = builder.Build();
app.UseDefaultFiles();
app.UseStaticFiles();

app.MapGet("/api/rooms/open", (RoomStore store) =>
    GameApi.Run(() => store.OpenTables()));
app.MapPost("/api/rooms/create", (RoomRequest request, RoomStore store) =>
    GameApi.Run(() => store.Create(request.Name, request.Avatar)));
app.MapPost("/api/rooms/{code}/join", (string code, RoomRequest request, RoomStore store) =>
    GameApi.Run(() => store.Join(code, request.Name, request.Avatar)));
app.MapGet("/api/rooms/{code}/state", (string code, HttpRequest http, RoomStore store) =>
    GameApi.Run(() => store.State(code, GameApi.Token(http))));
app.MapPost("/api/rooms/{code}/{action}", (string code, string action, RoomRequest request,
    HttpRequest http, RoomStore store) =>
    GameApi.Run(() => store.Act(code, GameApi.Token(http), action, request)));
app.Run();

record RoomRequest(string? Name = null, int? Bid = null, string? CardId = null, string? Avatar = null);
static class GameApi
{
    public static string Token(HttpRequest http) => http.Headers["X-Room-Token"].ToString();
    public static IResult Run(Func<object> action)
    {
        try { return Results.Json(action()); }
        catch (RoomError e) { return Results.Json(new { error = e.Message }, statusCode: e.Status); }
    }
}
