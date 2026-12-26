BINGSLOTS ROYAL JACKPOT WHEEL — INTERACTIVE
====================================

TRY THE SPINNING WHEEL FIRST
Open wheel-preview.html directly in Edge or Chrome.
Drag the outside of the wheel clockwise or counterclockwise and
release it, or click the gold SPIN button at the center (or SPIN WHEEL
below it). A short movement cancels rather than spinning. Swiping
changes only the animation direction, not the prize or its odds. The wheel accelerates, rotates four or more full turns,
and smoothly decelerates to the selected sector. The gold pointer
moves as the segment boundaries pass. The actual winning segment
always lands beneath the pointer. Click Reveal now if you want to
skip the animation. Practice mode has no effect on game balances.
The preview is self-contained, and can be used offline.

INSTALL THE NEW WHEEL IN YOUR EXISTING GAME
1. Back up your existing slots folder or commit your project first.
2. Copy all five files inside the extracted slots folder:
   index.html, jackpot-wheel.js, jackpot-wheel.css, features.js,
   features.css
   into Bingames-2.0/Bingames/wwwroot/slots/.
3. Open the installed index.html. Click Preview Jackpot Wheel
   in Game Features. Or play normally until three BONUS symbols
   appear in a completed spin. Your earned wheel opens automatically.
4. Test locally before pushing to GitHub.
   If you edited your own local game after the previous ZIP,
   merge your changes instead of blindly replacing index.html.

PRESERVED RULES
3/4/5+ BONUS symbols award 8/12/20 free plays plus a scatter payout
and unlock one additional wheel. Eight equal wheel sectors:
Grand (50,000 starting), Major (12,500), Minor (5,000),
Mini (2,500), and 5/10/15/20 extra free plays.
Each sector has a 1-in-8 chance conditional on earning the wheel.
All four jackpots grow on regular virtual-credit spins, and only a
winning meter resets. Original paylines, direct Grand/Major/Mini
center-row wins, artwork, progressive accounting, virtual-credit
balance key, history, and free-play retriggers are preserved.
The redesign does not change reel symbol probabilities or prize odds.
The saved award is revealed by the wheel; it is never credited twice.
The game remains free-to-play with no cash prizes.

TESTS
JavaScript syntax and simulated DOM tests passed for all eight
outcomes, both gesture directions, short-drag cancellation, pointer
cancellation, matching winning sector, the earned reveal happening
only once, and return to game. The original slot-game engine and
embedded artwork are unchanged. The installed browser executable
was unavailable, so real-browser mouse/touch and visual layout
testing could not be completed here. Open the self-contained
wheel-preview.html in Edge or Chrome and try a mouse or touchscreen
before copying the package to your project.
