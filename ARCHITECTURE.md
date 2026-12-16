# Sare Bhare architecture

The browser offers same-device and private online play across three-, six-, nine-, and twelve-stone versions using one deterministic TypeScript rules engine. The visual board, transport, and game rules are independent so the interface and cosmetics can evolve without duplicating gameplay.

## Files and responsibilities

| Area | Responsibility |
| --- | --- |
| `shared/game.ts` | Version registry, board graphs, mill lines, notation, initial state, legal destinations, captures, turn completion, results, and stable stone identity |
| `shared/game.test.ts` | Rule regression cases, including placement-to-movement transitions and Sare Bhare house rules |
| `src/` | React interface, accessible board controls, local sessions, online room controls, and presentation |
| `src/lib/api.ts` | Typed HTTP requests and multiplayer session/snapshot contracts |
| `server/index.ts` | Player/seat authentication, transactional rooms, revision checks, live snapshots, rematch votes, and built-asset serving |
| `server/storage.ts` | PostgreSQL persistence, temporary development storage, sessions, identities, linking, and outbox |
| `server/identity.ts` | Supabase identity verification and CrazyGames signature/game-ID verification |
| `supabase/migrations/` | RLS-protected player, match, action, and linking schema |
| `server/index.test.ts` | Live HTTP/SSE integration coverage with two authenticated clients |
| `public/covers/` | Marketing cover artwork |
| `src/lib/sceneThemes.ts` | Terrain, route, and landing material definitions for all 13 boards |
| `src/Components/TerrainBoard.tsx` | Lazy-loaded Three.js landscape, shadows, physical routes, and themed landing platforms |
| `public/themes-3d/` | Theme-picker thumbnails rendered from the actual 3D boards |

## Engine contract

`initialGame(variant)` creates a serializable `GameState` and defaults to the original nine-stone version. `VariantId` is `three`, `six`, `nine`, or `twelve`; `VARIANTS` and `getVariant` supply each graph, reserve count, mill list, and rules. `applyAction(state, player, action)` validates an action and returns a new state without mutating its input. Actions are `place`, `move`, `capture`, and `resign`; selection and hover stay in the browser.

The board ownership array matches the selected graph: 9, 16, or 24 entries. `placed` counts every stone ever placed during that game, including later captures. `stoneIds` parallels the board: placing a stone allocates an identity such as `P1-4`, moving preserves it, and capture removes it. This permits per-stone artwork and future animation without treating a stone's position as its identity.

`capturePending` keeps a mill-maker's turn active until a valid opponent stone is captured. `mill` contains the newly formed line points. Turn completion happens after capture, including a capture earned on the final placement, before any result checks.

Six, Nine, and Twelve preserve the original capture/movement rules: any opposing stone can be captured, adjacency applies at three stones, and a blocked player's turn skips. Fewer than three stones loses only after both reserves have been placed. Three ends immediately on the first mill without a capture phase. Twelve also ends in a draw if all 24 points become occupied without a capture. No automatic repetition or move-count draw has been added.

## Local data flow

```text
point activation → UI selection or action → shared engine → updated state → board and history
```

The local board is the source of truth. Invalid actions leave it unchanged. Names, sound, hints, and cosmetic choices belong to presentation rather than the rules engine.

## Online data flow

```text
player action + expected revision + seat token
    → POST room action
    → validate seat, connections, revision, and rules
    → authoritative state
    → SSE snapshot to both players
```

Creating a room accepts an optional `variant` validated against the shared registry; an omitted value is `nine`, and unknown values are rejected. Joining cannot change the host's selection. Creating or joining returns a cryptographically random seat token and a public snapshot containing the game's version and match ID. Account-bound seats retain the issuing session's hash and require that session to remain active. Sign-out closes its streams and rejects its room credentials without affecting unrelated devices. PostgreSQL action transactions share-lock the session before applying rules, serializing acceptance against logout. Snapshot player records expose names and connected status, never authentication tokens. The browser retains its own token for reconnection. Fetch-based SSE, action, and rematch requests use a Bearer header. Legacy event query-token authentication remains compatible.

Each room has two seats. Active event streams determine presence; losing one of several streams for the same seat does not disconnect the other streams. Actions pause while either player is offline. SSE reconnects restore the authoritative snapshot without replaying speculative moves. Stale revisions are rejected and trigger snapshot recovery. UUID request IDs prevent duplicate actions after uncertain network responses. Rematches need both votes, then create a new match while retaining the room/version and advancing revisions.

## Serving and lifecycle

Development runs Vite and the Node server together. Vite serves `/sare-bhare/` and proxies `/api` to port 3001. The built application uses one Node origin: `/sare-bhare/` for static assets and `/api` for rooms. Root `/` redirects to the game.

The server bounds JSON bodies, validates names and actions, rejects static path traversal, sends live heartbeats, and cleans disconnected rooms after six hours. A single process supports up to 1,000 rooms. PostgreSQL commits room state, match history, accepted actions, and outbox notifications atomically. Restarting preserves configured database state; connections remain process-local, so multi-instance hosting is not supported. Without a database, development storage is temporary and explicitly reported.

## Verification

`npm run lint`, `npm run check:server`, `npm test`, and `npm run build` are independent checks. The CI workflow runs them on Node 24. The server integration tests bind temporary localhost ports and require permission to open local sockets in restricted environments.

## Physical board presentation

A fixed orthographic camera projects the ground plane onto the same point coordinates used by HTML buttons and stable coin elements. All 3-, 6-, 9-, and 12-stone routes come from the selected version’s exact adjacency graph. Procedural scenery has ground and projected-height clearance from every route and landing. Mountain rivers use wooden docks; volcanic channels use basalt pads; grass and rocks use stone landings; forests use tree stumps; beach paths use sand islands; city roads use plazas. The four original material themes use raised inlays and pedestals.

Scene themes are independent of the rules and network state. The renderer rebuilds only for theme or board-version changes. Static scenes render on resize; water, lava, and ocean shaders animate at a capped frame rate, pause while the page is hidden, and stop under reduced-motion preferences. Pixel ratio is capped at 1.6. Meshes, textures, renderer resources, and the WebGL context are released on teardown. Accessible HTML hit targets and keyboard navigation remain active above the scene. The existing SVG board is retained if WebGL is unavailable.

## Physical pieces and movement

`src/lib/PieceModels.ts` builds true Three.js discs and articulated cat, robot, human, bird, and skull figurines on colored plinths. `pieceMotion.ts` contains pure family-specific placement, movement, and capture poses. `PieceLayer.ts` associates actors with authoritative stable stone IDs, rebases interrupted moves, releases captured models, and clears animations on a reset. Cosmetic style switches rebuild models without touching rules or state. Reduced motion snaps directly to the authoritative landing.

The lazy terrain renderer syncs the piece layer separately from the terrain, so moves do not rebuild scenery. Its capped scheduler wakes for piece motion or selection, pauses when hidden, and renders static scenes only when needed. Model geometry is cached across actors; material opacity is per actor so a capture cannot fade another piece. HTML buttons still own pointer, touch, and keyboard input. Actual rendered model pairs populate the appearance picker under `public/pieces-3d/`.

## Audio presentation

`soundScore.ts` derives cues from consecutive accepted revisions and generates deterministic layered score data. `GameAudio.ts` synthesizes tones and filtered noise through a shared, gesture-unlocked context, gain and compressor; `useGameAudio.ts` manages stored preference, visibility and state observation. Both online seats hear the same live action using their independently selected cosmetics. Selection is local. Duplicate/presence snapshots, restores, resets and missed-action catch-up remain silent. Mute cancels voices; backgrounding suspends audio. See [audio](docs/AUDIO.md).

## Release preparation

The Dockerfile builds with Node 24 and runs one unprivileged room process. Standard Node hosting uses the same `npm run build` / `npm start` path. Production requires database configuration. `npm run test:release` owns an isolated server explicitly using temporary storage. CI installs Chromium and runs that suite after lint, server type checking and Node tests. Public hosting is a separate step; no push triggers a deployment. See [backend setup](docs/BACKEND.md) and [deployment](docs/DEPLOYMENT.md).
