# 3D pieces — implementation and verification

The six coin styles are physical Three.js models on player-colored bases. Animals are cats with paws, ears, muzzles and tails; robots have articulated limbs and antennae; humans have heads, bodies, arms and legs; birds have modeled wings, beaks and tails; skulls have faceted crania, eye sockets, jaws, teeth and crossed bones. Classic coins are sculpted discs.

Each family has its own motion: classic discs glide, cats bound and wag their tails, robots march in mechanical steps, people walk with alternating limbs, birds hop and beat their wings, and skulls hover and twist. Placement and capture motion is also styled. This is presentation only: all families retain identical game rules, adjacent movement, and capture eligibility.

Stable stone IDs keep each model attached to its authoritative piece. Incoming moves rebase from the current displayed position; style switches do not change game state. Captures fade only the removed piece. New games and rematches clear outstanding motions. Reconnection snapshots can snap to the authoritative board without replaying missed animations. Reduced motion settles pieces immediately.

## Verification completed

- 53 automated rules, server, model, motion, and audio tests pass.
- 120 seeded game simulations across Three, Six, Nine and Twelve, capped at 240 actions each, preserve stone identities, reserves, captures, legal turns, and source-state immutability.
- All six piece families were checked against all four game variants in the browser: 24 combinations, including moved mills, captures, first-mill wins, and exact final landing coordinates.
- Browser checks cover rapid consecutive placements, refresh/resume, resetting the board mid-animation, switching styles, reduced motion, maximum 24-piece occupancy, and small-screen end-game controls.
- Two independent online clients using different 3D styles synchronize placements, mills and captures. Checks include wrong-turn rejection, refresh/reconnect, resignation, mutual rematch, and disconnect pause.
- All 13 board themes were checked with character pieces and animated movement.
- Phone portrait/landscape, tablet, desktop and 4K viewport layouts fit without page scrolling; appearance selectors remain paginated.
- Production build, ESLint, server type checking, and whitespace checks pass.

Browser coverage uses desktop Chrome with software WebGL and mobile/touch emulation. Physical iOS/Android device performance has not been benchmarked. The SVG/HTML fallback remains available when WebGL cannot initialize.

## Rerun

In the repository, run `npm run dev`, then in another terminal run `npm run test:browser`. Alternatively, `npm run test:release` builds and verifies an isolated production service. The browser suite expects Google Chrome by default. `BROWSER_CHANNEL` can select another installed Playwright browser channel; `GAME_URL` can select another running game origin. `npm test` runs the 53 Node tests without requiring a browser.
