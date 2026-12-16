# Sare Bhare game design

Sare Bhare is a deliberate two-player game about setting traps, opening lines, and choosing which stone to remove. The redesign gives the existing logic a clear board and readable decisions, with enough guidance for a first game and little visual distraction once the rules are familiar.

## Versions and rule choices

Select a version before creating a local game or online room. The board, reserves, and guide follow that selection; rematches retain it.

| Version | Board | Stones each | Mill lines | Outcome |
| --- | --- | --- | --- | --- |
| Three | Nine-point grid, including diagonals | 3 | 8 | First mill wins; no captures |
| Six | Two nested squares with midpoint connectors | 6 | 8 | Mills earn captures |
| Nine | Original three-square board | 9 | 16 | Mills earn captures |
| Twelve | Three-square board plus four corner diagonals | 12 | 20 | Mills earn captures; an uncaptured full board draws |

The board families follow [Wikipedia's Morris variants](https://en.wikipedia.org/wiki/Nine_men%27s_morris#Variants). Three uses the adjacent-movement option described in [Three Men's Morris](https://en.wikipedia.org/wiki/Three_men%27s_morris#Rules). The chosen Six and Twelve presets use Sare Bhare house rules so they play consistently with the original Nine. They do not claim to implement every regional or tournament convention.

The original Nine graph has 24 points, three nested squares, and four midpoint connectors. Each side has nine stones. A mill is one of the 16 marked three-point lines; neither diagonals nor a line across its empty center count. Twelve adds the marked corner diagonal mill lines, and Three's grid includes its marked diagonals.

Six, Nine, and Twelve share these house rules:

| Situation | Sare Bhare rule |
| --- | --- |
| New mill | Capture one opposing stone before the turn ends |
| Opposing stone belongs to a mill | It can still be captured |
| One action makes two mills | Capture one stone |
| Exactly three stones remain | Continue moving along adjacent points |
| Current player has no legal move | Skip that turn |
| Fewer than three stones remain | Lose after all reserves on each side have been placed |
| Re-form a previously broken mill | Earn another capture |

Three has no capture phase. If no one wins during placement, players move to adjacent linked empty points until a mill wins. Twelve checks for a full-board draw after the final placement and any capture owed by that placement, before treating a player as blocked. Standard presets with protected mills, flying, or blocked-player losses can be separate future choices rather than silent changes to these rules.

Both players cannot be blocked at once on a connected board with an empty point. Any nonempty proper set of occupied points has an edge to an empty point. The player owning that boundary stone has a legal adjacent move. Nine has at most 18 occupied points, leaving at least six empty; Six leaves at least four and Three leaves at least three. Twelve either has an empty point after a capture or reaches its full-board draw. Skipped turns therefore cannot loop forever with both players blocked. Repeated player choices can still repeat a position; no automatic repetition or move-count draw has been added.

## Three screens without page scrolling

First-time visitors enter a guest name or continue as Guest. The device remembers that name; optional Account sign-in and platform linking become available when configured. The next screen contains only play mode and board version, then Start. Returning visitors skip guest entry; saved matches resume. New game returns to setup without discarding the match until Start.

The application fits the viewport in portrait and landscape. The board uses the smaller available width or height; it does not grow the document. Room controls and themes open overlays. Help and move history use paginated overlays, with five history entries per page. The visual viewport height adapts when the mobile keyboard opens.

## Match flow

1. Choose a version, play mode, and player names on the setup screen, then select Start game or Create private room. Online invitees join the host’s fixed version. Explicitly started matches, including empty boards, resume after refresh.
2. Place one stone at a time. Show the active side, number left to place, and a short instruction.
3. In Three, a mill ends the game. In the other versions, keep the mill-maker active and show the eligible opposing stones. Completing the capture ends the turn.
4. Once both players have placed their reserves, select a stone and choose a highlighted adjacent empty point.
5. Keep the active mobile screen focused on the turn, board, and player counts. History is collapsed by default; instructions remain available from How to play. There are no variant or mode pickers during play. New game opens draft setup; cancelling preserves the current game. Online rematches require both players’ agreement and retain the version. Disconnected rooms provide a Leave room route back to setup.

## Board interaction

Desktop players click points to place, select, move, or capture. Clicking a different friendly stone changes selection. Legal destinations are distinct from the selected stone and from capture targets. An invalid choice does not advance the turn.

Keyboard players use Tab to reach board controls. Arrow keys move focus to a nearby point in the chosen visual direction. Enter or Space activates the focused point; Escape clears a selected stone. Accessible labels identify the coordinate, owner, and available action. Turn changes and game messages should be available as live text, and focus indicators should remain visible.

Touch players tap the same controls. The board scales to the available width; tap targets extend around visible points. Essential game state and actions remain available without hover. Side panels stack below the board on small screens.

## Visual direction

Use a warm, quiet playing surface, strong stone silhouettes, and a restrained palette. The board should carry the visual weight. Active player, selected stone, available move, and pending capture each need clear cues. Motion should explain placement, selection, and mills; respect reduced-motion preferences.

Names and instructions use everyday language. Keep the house rules visible in a short guide. Position notation supports precise move history and discussion without making coordinates a prerequisite to playing.

## Stone covers and future variety

Each stone has a stable identity separate from its current point. A cosmetic cover can therefore stay attached while that stone moves, and disappear when it is captured. Artwork belongs under `public/covers/`; rendering should retain a visible ownership cue, including when both players choose similar artwork. The base stone style remains a complete playable option.

This is a foundation for visual personalization. It does not add unlock requirements, a store, payments, collectible mechanics, or advantages from cosmetics. Future covers should be easy to add through presentation data without modifying the legal-move engine.

## Online expectations

The server fixes the version when a room is created, decides whether every move is legal under it, and sends the resulting board to both players. A local selection is private UI state; it is not a network move. Pause game actions if an opponent disconnects, show that state plainly, and restore the current board when they return. Prevent stale requests from applying to a newer board.

Private room links work only where the Node backend is reachable. Running on localhost supports local testing; a shared LAN address supports two nearby devices. The backend MVP adds Supabase-backed durable matches, player identity, and source-confirmed platform linking. Public hosting and provider configuration remain separate setup steps; moderation and matchmaking are deferred. See [backend setup](BACKEND.md).

## Useful playtest questions

- Can first-time players understand when a line counts as a mill?
- Is it obvious which stones can be captured under the house rules?
- Does skipping blocked turns create satisfying traps and counterplay?
- Can both players follow reserve counts and the transition to movement?
- Do mobile players hit the intended point consistently?
- Does online waiting/reconnection make the next available action clear?

Changes to these answers should guide the next iteration before adding clocks, ratings, spectator rooms, or alternate rules.

## Independent board and coin choices

Board & coins has two tabs. Board themes include Manuscript, Water garden, The original, Woodland, After hours, Grassland, Lava fields, Trees, Mountains, Rocks, Beach, Forest, and Buildings. Water and lava animate their channels along the exact legal graph; other terrain is decorative.

Coin styles are Classic coins, Animals, Robots, Humans, Birds, and Skulls. Each style is a physical 3D model on a player-colored base, with its own placement, travel, and removal animations. Cats bound, robots march, people walk, birds beat their wings, and skulls hover. These styles do not change rules or abilities. Board and coin preferences persist independently on the device. Each tab shows four choices per page so the selector stays inside short screens. Reduced motion disables channel flow and motif animations.

## Miniature 3D landscapes

All themes now render physical terrain with directional lighting and shadows. Water garden and Mountains use raised peaks around flowing rivers and wooden dock landings. Grassland uses raised grass with cobbled stone paths. Lava fields use volcanic peaks, hot channels, and basalt platforms. Trees and Forest use groves around dirt trails and tree-stump landings. Beach uses ocean around sand routes and island landings. Buildings uses raised city blocks around roads and plaza landings. Rocks uses boulders around stone routes. Manuscript, The original, Woodland, and After hours use physical material slabs, frames, raised inlays, and pedestals.

Terrain stays clear of playable routes and points, and every version uses the same authoritative graph. Shadows and raised surfaces communicate depth while taps, keyboard navigation, and coin selection keep the same coordinates. Theme thumbnails show the actual rendered scenes. Flowing surfaces respect reduced-motion preferences.
