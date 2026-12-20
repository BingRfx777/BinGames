BING'SLOTS — ROYAL NIGHTS
=======================
Free-to-play slot game with virtual credits only. No real money or prizes.
Built in HTML, CSS and vanilla JavaScript. No external dependencies, server,
package manager, API keys or build command required.

PLAY LOCALLY ON WINDOWS
1. Extract all files into one folder.
2. Double-click index.html to open the game in your browser.
3. Use SPIN, +/-, Sound, Turbo and Paytable. You can use Space to spin,
   Up/Down arrows to adjust the wager, and M to toggle sound.
4. If your browser allows local storage, progress will persist. Reset Demo
   restores the starting 2,000 credits and local game statistics.

EDIT IN VISUAL STUDIO OR VS CODE
Open the extracted folder. The three main files are:
  index.html  — page structure
  styles.css  — branding, colors, reel symbols, layout and animations
  app.js      — spin logic, paylines, credit payouts, sound and state

PUBLISH ON NETLIFY
1. Unzip the archive. Keep index.html, styles.css and app.js together.
2. Sign in to Netlify and open your existing site (or create a new site).
3. In the manual deployment area, upload/drag the extracted project folder.
   Its index.html must be at the root of the uploaded folder.
4. For a Git-connected deployment, commit these files to the publishing
   directory. Publish directory is the project root, with no build command.
5. Use the resulting HTTPS site link on Windows, iPad or a phone.
   If you are replacing an existing deployment, keep a backup first.

GAME RULES
- 5 reels, 3 rows, 10 fixed paylines, bets of 10–500 virtual credits.
- Matching symbols from the leftmost reel pay according to the paytable.
- WILD substitutes for regular paying symbols; BONUS is a scatter symbol.
- 3 / 4 / 5+ BONUS symbols award 8 / 12 / 20 free spins plus a scatter payout.
- Free spins keep the triggering wager and never deduct credits.
- Exact five-symbol center-line matches award simulated local jackpots.
- Each spin is resolved and saved before the reel animation, so reloading
  does not repeat an already-settled spin where browser storage is available.
- Credits and progressive jackpot meters are local to each device/browser.
- There is no multiplayer, account system, cash value, payment processing,
  backend or real-money wagering. This is a recreational demo, not
  independently audited gaming software.

TESTING
Game logic was checked with deterministic JavaScript tests including
paylines, wilds, scatter/free spins, credits, progressive jackpots, persistence,
bet controls, reset and zero-credit behavior. The HTML was parsed for duplicate
IDs. The responsive CSS targets desktop, tablet and phone widths; actual
browser rendering and physical iPad testing could not be completed in the
available test environment, so verify the layout in your browser before
replacing your live site.
