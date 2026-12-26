# BingSpades — Solo and Multiplayer Visual Studio Edition

BingSpades is a purple-and-gold Spades game with individual Solo Play and partnership Multiplayer. The Visual Studio solution is an ASP.NET Core web application targeting .NET 10. The game opens in a browser and has no third-party package dependencies.

## Run in Visual Studio 2026

1. Extract the entire ZIP file.
2. In Visual Studio Installer, install **ASP.NET and web development** and the **.NET 10 SDK** if missing.
3. Open `BingSpades.sln`.
4. Select the BingSpades startup profile and press **Ctrl+F5**.
5. Your main menu opens in your browser at http://localhost:5095.

## Solo Play

Choose Solo Play to compete independently against Mason, Violet, and Jade. Each of the four players has an individual bid, tricks, score, and bag count. There are no partners. You can bid nil or blind nil, choose Casual, Standard, or Expert computer difficulty (Expert is the default), and play until a unique leader reaches 500 points. You can also open `BingSpades/wwwroot/index.html` directly for offline solo play.

## Multiplayer

The multiplayer page requires the running ASP.NET Core server (not a file:// page). It supports discoverable open tables with up to four humans, and Expert computer players fill unused seats when the host starts. No access code is required. Anyone connected to the same BingSpades server can see and join a waiting table. The list shows the host display name and occupied seats, but never player session tokens or hidden cards. The second person to join is the host's partner. Each player sees only their own cards. Bids, moves, trick winners and scores are validated and synchronized by the server.

1. On the main menu, choose **Multiplayer**.
2. Enter a name and choose **Create table**.
3. Friends open Multiplayer on the same BingSpades server. Your named table automatically appears in the available tables list.
4. They enter their name, select your table, and choose **Join table**. The list automatically refreshes and includes a manual Refresh button. Full, already-started, or inactive tables are not listed.
5. The host chooses Start match. Everyone bids, plays cards in turn, and sees synchronized scores.
6. The host starts the next round or match when the round ends.

### Testing multiplayer on one Windows PC

Open the game in two separate browser windows (one normal and one InPrivate/incognito), both using http://localhost:5095. Create a table in one, select that table in the other, and start the match. Keep both windows open. A refresh in the same tab can resume that player's session. Choosing Leave table explicitly releases the seat to a computer during play.

### Playing on another device on your trusted local Wi-Fi

Run the server from the **BingSpades** project directory (where the .csproj file is):

```powershell
dotnet run --no-launch-profile --urls http://0.0.0.0:5095
```

On Windows, use `ipconfig` to find the PC's private IPv4 address. On a second device connected to your same trusted private network, open http://YOUR-PC-IP:5095 (replace YOUR-PC-IP with that address). Windows Firewall must allow the app on the private network. Stop the server when done. Do not expose this development HTTP server directly to the public internet.

### Hosting online

To play over the public internet, publish the **full ASP.NET Core project** to a compatible server with HTTPS, then share that server's URL. A static-only host can serve Solo Play but **will not run multiplayer**. Room state is currently in server memory; use one server instance, and expect rooms to reset when the app restarts. There is an open-table directory for this server, but no account system, password-protected rooms, or persistent database yet.

## Smooth dealing

Every new hand animates 52 cards from the center deck to all four seats, with a staggered glide and progress count. A **Skip animation** button gets straight to bidding. Reduced-motion preferences are respected. Animation is cosmetic; the rules, cards and scores are unchanged.

Adjust `STEP_MS` and `FLIGHT_MS` near the top of `wwwroot/deal-animation.js` to change the speed.

## Smooth card play

Played cards glide from the current hand or opponent seat into their exact trick position. The remaining hand slides closed, and completed tricks glide toward the winning player. Both game modes share the same animation. Motion is cosmetic and does not affect bidding, card legality, scoring, or network state. Reduced-motion preferences disable these transitions.

Adjust `THROW_MS`, `COLLECT_MS`, and `HAND_SHIFT_MS` in `wwwroot/trick-animation.js` to customize the speed.

## Faster gameplay

Computer turns now wait 260 ms in solo mode instead of 630 ms, and the table holds a completed trick for 520 ms instead of 1.25 seconds. Card throws take 210 ms, with a shorter collection and hand shift. Multiplayer polls for updates every 220 ms during active play (plus network time), with a slower interval while waiting or bidding. The ASP.NET server now schedules computer moves after 200 ms and holds completed tricks for 560 ms. A markup cache avoids rebuilding unchanged game panels; a move is still validated by the server. Real multiplayer response time depends on connection and hosting.

## Expert computer opponents

Expert is the default Solo difficulty, and it is also used for computer seats in Multiplayer. **New game** lets you choose Casual, Standard, or Expert in Solo Play. Expert bases its bid on sampled plausible deals and uses up to 10 information-set simulations per candidate move. It tracks played cards, inferred voids, remaining trump cards, contract progress, nil protection, and bag penalties. It evaluates estimated scores instead of always taking the highest card. Only its own actual hand and publicly observed cards are used; hidden opponent hands are randomized in the simulation. It does not inspect the real hidden cards. The ASP.NET server uses the same style of bounded simulation for partnership play.

## Files to customize

| File | Purpose |
| --- | --- |
| wwwroot/index.html | Home menu with both game modes |
| wwwroot/solo.html | Solo game page |
| wwwroot/multiplayer.html | Table creation, open-table discovery, lobby and multiplayer game |
| wwwroot/styles.css | Table, cards and scoreboard |
| wwwroot/modes.css | Menu and multiplayer lobby designs |
| wwwroot/app.js | Solo game interface |
| wwwroot/engine.js | Solo engine and shared bidding suggestion |
| wwwroot/expert-ai.js | Expert bidding and card-aware rollout strategy |
| wwwroot/multiplayer.js | Multiplayer interface and synchronized room requests |
| wwwroot/deal-animation.js | Shared smooth 52-card deal animation |
| wwwroot/trick-animation.js | Shared smooth throw, hand spacing and trick collection |
| wwwroot/render-cache.js | Prevents unnecessary DOM redraws |
| Program.cs | Web host, open-table directory, and room API endpoints |
| RoomStore.cs | Server-authoritative multiplayer game and room rules |
| ExpertSpades.cs | Server-side Expert computer strategy |

## Optional testing

Run `node Tests/engine.test.js` with Node.js installed to check the engine, and `node Tests/individual-scoring.test.js` to verify independent bids, nil, bags, winners, and individual computer play. Run `node Tests/expert-ai.test.js` to compare Expert with Standard, confirm legal moves, and verify hidden-hand isolation. Run `node Tests/deal-animation.test.js` to verify animation scheduling and cleanup with a simulated DOM. Run `node Tests/trick-animation.test.js` to check card-flight scheduling, duplicate-render handling, collection and cleanup. Run `node Tests/render-cache.test.js` to verify unchanged panels are not rebuilt. Run `node Tests/fast-play.test.js` to drive a full round through the solo UI controller with a simulated clock. 
With the Visual Studio app running, run `powershell -ExecutionPolicy Bypass -File Tests/multiplayer-smoke.ps1` from the extracted solution root to exercise the open-table discovery flow, joining, two simulated human players from bidding through a full round, and shared scores. Run `node Tests/open-tables.test.js` for the browser-side directory and joining logic.

## Notes

Solo Play uses individual scoring for all four players; regular bids are worth 10 points per trick bid when made and -10 per trick bid when set. Extra tricks are +1 and accumulate as individual bags; failed nil or blind nil tricks are individual bags. Nil is ±100 and blind nil ±200. Every 10 bags earns a -100 penalty. A unique leader at or above 500 wins; ties continue. Multiplayer retains its original partnership scoring and end condition (500 or a team reaches -200). Human players must explicitly leave to release their seats; an unexpected disconnect can be resumed by reloading their original tab. Multiplayer is an initial room-based implementation and is not a public hosting service by itself.

## Royal Table 3D redesign
The visual upgrade applies consistently to the home, solo and multiplayer pages:
- layered, reflective gold edging; padded black rail; wood border and inset felt;
- spade-pattern room, embossed BingSpades mark, glossy player medallions, decorative purple card backs and matching score panels;
- Classic Green is the initial choice on a fresh browser to match the reference. Local saved preferences are retained. Royal Purple, Black & Gold and Vegas Red are also available;
- desktop scores flank the table, the player's hand spans the bottom, and small screens stack panels below the game.
The design is HTML/CSS, not a flattened screenshot or a WebGL model. Customize `BingSpades/wwwroot/royal-3d.css`; table preferences are in `table-selection.css` and `table-selection.js`. Original solo rules, server multiplayer, and expert AI are unchanged.

Open BingSpades.sln with Visual Studio, restore/build and run the ASP.NET Core project. The online tables need this application's running ASP.NET Core server. Static-only hosting cannot supply its room API.
