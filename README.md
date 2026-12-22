# Bingames 2.0 — The Game Club

A single Visual Studio 2026 / ASP.NET Core (.NET 10) solution, with a redesigned purple-and-gold game lounge, all three existing games, and a new skill-challenge club system.

## Run locally
1. Extract this ZIP into a new folder. Keep your previous edition as a backup.
2. Open `Bingames.sln` in Visual Studio with the ASP.NET and web development workload and .NET 10 SDK.
3. Select Bingames as the startup project and press Ctrl+F5.
4. The lobby opens at http://localhost:5098. Create a free profile or play any of the original games as a guest.

## New club features
- Profile: choose a public nickname and eight avatar symbols. Profiles are identified by a random, HttpOnly browser cookie; no email or password required. A display name is copied into the multiplayer forms on this device so users can still change it before joining.
- Daily challenges: five Spades trick questions and five Word Scramble questions, with up to 500 points per challenge. Two challenges per UTC day.
- Server scoring: the correct answers are omitted from the quiz response until submission; each profile can finish each challenge once per day. Repeated submissions are rejected. A submitted answer list is scored by the server.
- Royal Challenge: a free, asynchronous weekly skill competition. The leaderboard totals challenge points from Monday 00:00 UTC through the next Monday. Ties share a ranking. The top ten are shown, and your own rank is displayed separately. This is not a live seeded/bracket tournament.
- Lifetime ranks: Bronze, Silver, Gold, Platinum, Diamond and Royal Champion, based on total daily challenge points. No cash value, purchases or prizes.
- Profile deletion permanently removes its club scores and clears the session cookie.
- Club features require the ASP.NET Core server. The three existing games can still be launched without a profile.

## Original games included
- **BingSpades:** Expert computer players, faster card play, smoother animation, individual solo scoring and code-free public tables for multiplayer.
- **BingWords:** existing built-in dictionary, computer opponent, game boards, local play and online two-player tables.
- **BingSlots:** Royal Nights smooth-spin edition with virtual credits, bonus spins and simulated jackpots. No real money or cash prizes.

## Data and deployment
The combined app serves all three games. Multiplayer rooms are transient memory state. The club uses a server-side JSON data file in `Bingames/App_Data/club.json` by default. The cookie stores a random token; the server database stores its hash. The profile is device/browser-specific: clearing the cookie loses access to that profile. Sign-in and account recovery across devices are not implemented. The JSON file is excluded from Git and Docker build context. Back up the file if you want to preserve club scores. Do not publish the data file.

A Dockerfile is included at the solution root for deployment from a GitHub repository:
1. Create a private repository in Visual Studio, including this solution and Dockerfile.
2. For the existing BinGames repository, keep the `Bingames-2.0` folder at the repository root. In Render, use the existing BinGames Web Service with branch `main`, runtime Docker, Root Directory `Bingames-2.0`, and Dockerfile Path `./Dockerfile`. If instead the solution files are placed directly at the root of a new repository, leave Root Directory blank.
3. Deploy. The container binds to port 10000. Use the Render-provided HTTPS URL to test.
4. For persisted club data, configure a persistent disk on the host and set environment variable `BINGAMES_DATA_PATH` to a writable file on that disk (for example `/var/data/club.json`). Without persistent storage, scores can be lost on a redeploy/restart on ephemeral hosting. Run one server instance; a shared database is necessary before scaling across instances.

The club implementation is an MVP; it is not a payment-ready account system and does not have production anti-abuse protections, cross-device account recovery, or a sanctioned competitive integrity system. Weekly scores are intended for casual entertainment. Keep BingSlots virtual-credit only.

## Edit
- `Bingames/wwwroot/index.html`: lobby layout
- `Bingames/wwwroot/assets/club.css`: new dashboard and responsive styles
- `Bingames/wwwroot/assets/club.js`: lobby interaction and API calls
- `Bingames/ClubStore.cs`: profile storage, quiz question generation, scoring and leaderboard
- `Bingames/Program.cs`: HTTP routes
- `Bingames/wwwroot/{spades,words,slots}/`: original game frontends
- `Bingames/RoomStore.cs`, `ExpertSpades.cs`, `WordRoomService.cs`: original multiplayer implementations

## Verification
All original Spades and Word JavaScript regression tests, Word Node HTTP multiplayer tests, Slots rules tests, and new mocked club controller test passed. Static page link, ID and JavaScript syntax checks passed.

The execution environment did not have .NET SDK or a working browser. The new ASP.NET Core endpoints and Docker image still need compilation and end-to-end testing in Visual Studio. When running locally, the optional PowerShell smoke script `Tests/Club/club-smoke.ps1` creates a temporary profile, tests server scoring/rank and duplicate submission prevention, and deletes it at the end. Run it in PowerShell with the server running:
```powershell
pwsh -File Tests/Club/club-smoke.ps1
```

The existing Spades server smoke script is at `Tests/Spades/multiplayer-smoke.ps1`. The browser-controller test is at `Tests/Club/club-controller.test.cjs` (Node.js).

Dictionary license: `DICTIONARY-LICENSE.txt`.

## Restore bingamesplay.com

This recovered archive contains the complete `Bingames-2.0` folder. It is not a new game edition. Keep the existing GitHub repository (BingRfx777/BinGames), Render service and GoDaddy DNS settings.

1. Extract the ZIP on Windows. Open the extracted `Bingames-2.0` folder: the Dockerfile, Bingames.sln, Bingames, Tests, and supporting files should be directly inside.
2. Back up your current project and club data before replacing anything.
3. In your existing local Git repository, replace the contents of its `Bingames-2.0` directory with the recovered contents. Do not create a second nested `Bingames-2.0` directory. Do not commit private local data, secrets, or build output.
4. In Visual Studio or GitHub Desktop, review the changed files, commit and push to `main`. If using GitHub's upload page instead, open the existing `Bingames-2.0` directory before uploading its contents (not the ZIP), and check for obsolete files that may remain.
5. In Render, keep Root Directory `Bingames-2.0` and Dockerfile Path `./Dockerfile`. Deploy the latest commit if it does not deploy automatically.
6. After the deploy is Live, visit https://bingamesplay.com and test the lobby and each game.

The existing lobby links use the lowercase directories `spades`, `words`, and `slots`. Do not rename these to the marketing names without updating links and references. Render uses a case-sensitive Linux filesystem.
