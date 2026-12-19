# Sare Bhare

**A board. A friend. Your next move.**

Sare Bhare is a two-player Morris strategy game for phones, tablets, and computers. Place equal pieces, form lines of three, capture, and plan the next trap. Play together on one device or invite a friend to a private online room.

![Sare Bhare board and pieces](public/brand/sare-bhare-icon.png)

The game includes four rules variants, played on a Woodland board with classic coins. The code also holds 33 boards and 26 coin styles, switched off for now.

## Play locally

Use **Node.js 24 or newer**:

```sh
npm ci
npm run dev
```

Open [localhost:5173/sare-bhare/](http://localhost:5173/sare-bhare/). This starts Vite on port 5173 and the room server on port 3001, with `/api` forwarded automatically.

1. First visit: sign in with an email magic link or choose Play as guest. No player name is requested on the welcome screen. Google and Apple are deferred.
2. Setup: choose Same device or Online room, a version, and player names. Signed-in names are filled automatically; email-only accounts default to the part before `@`. During a local match, tap the pencil beside either player’s name to edit it without resetting the board.
3. Play: the screen focuses on the board, turn, and reserves. The version stays fixed until New game; cancelling setup preserves the current match.

All three screens fit the viewport without page scrolling. Help, appearance, and move history use paginated overlays. Tap or click a point to play. Keyboard players use Tab to reach the board, arrow keys to move focus, Enter/Space to activate, and Escape to clear selection.

## Invite a friend

Choose Online room, create a room, and share the link or six-character code. Your friend joins the host's chosen version. The authoritative server validates both players' actions. Play pauses if either player disconnects, and both players must agree to a rematch.

Refresh the original tab to restore your seat, or use Account > Find my rooms from a linked device. A room code alone cannot reclaim an occupied seat. With Supabase configured, committed matches survive server restarts. Without database configuration, local development uses temporary in-memory rooms.

See [multiplayer MVP setup](docs/BACKEND.md) for Supabase migrations, Google/Apple/email configuration, linking codes, CrazyGames builds, and Node hosting. No external project or hosting account is created automatically.

For devices on the same Wi-Fi, use the host computer's LAN address instead of `localhost`, for example `http://192.168.1.20:5173/sare-bhare/`. A localhost invite works only on the host computer. Public online play requires the hosted Node service described in [deployment](docs/DEPLOYMENT.md).

## How to play

| Version | Board | Pieces per side | Goal |
| --- | --- | --- | --- |
| Three | Nine-point grid with marked diagonals | 3 | First line of three wins; no captures |
| Six | Two squares, 16 points | 6 | Make mills and capture |
| Nine | Three squares, 24 points | 9 | Make mills and capture |
| Twelve | 24 points with corner diagonals | 12 | Make mills and capture; an uncaptured full board draws |

Six, Nine, and Twelve use the established Sare Bhare rules:

1. Take turns placing one piece on any empty point. Player one starts; each rematch swaps who goes first.
2. Three of your pieces along a complete marked line form a **mill**. Capture one opposing piece, including a piece in an opposing mill. Two mills made in one action still earn one capture.
3. After both reserves are placed, select a piece and move it to an adjacent empty point connected by a line. Pieces never fly, including when only three remain.
4. Complete a pending capture before the next move. Breaking and later reforming a mill earns another capture.
5. After placement, fewer than three pieces loses. A blocked player skips their turn.

Three ends on its first mill. If neither player wins during placement, move along connected lines. Twelve checks for a full-board draw after resolving any capture owed by the final placement. The presets share Sare Bhare house rules and do not claim strict tournament Morris rules. Repetition and move counts do not automatically draw. See [game design and exact rule choices](docs/GAME_DESIGN.md).

## Appearance and audio

The game ships one look: the **Woodland** board with **classic coins**. The other boards, matched sets and coin styles are still in the code, with the **Board & stones** picker hidden. Set `STYLE_CHOICE` to `true` in `src/lib/skins.ts` to bring the picker back; `FIXED_SKIN` and `FIXED_COIN` there choose the look while it is off.

The collection registry lives in `src/lib/collections.ts`. With the local Vite server running, `node scripts/render-collections.mjs` renders the WebP previews from the board and miniature models in Chrome. Pass a board ID such as `diwali` to regenerate a single pair. While the picker is off, `tests/browser/themes.mjs` and `tests/browser/collections.mjs` are not run.

The sound button enables audio and remembers your choice. Material taps, character footsteps/wingbeats/servos, mills, captures, and results have separate short cues. Both online players hear accepted live actions; restored or duplicate snapshots stay silent. Audio is generated locally with Web Audio. Browser gesture requirements apply, and a muted game remains fully playable. Reduced motion settles models and shortens movement sounds. A 2D fallback remains available if WebGL cannot initialize.

## Build and run the complete app

```sh
npm run build
npm start
```

Open [localhost:3001/sare-bhare/](http://localhost:3001/sare-bhare/). One Node service now serves the built game and online API. `PORT` sets its port; `HOST` defaults to `0.0.0.0`. `GET /api/health` returns the service health. Development assumes the backend port is 3001 unless Vite's proxy is also changed.

See [deployment](docs/DEPLOYMENT.md) for standard Node hosting, the included Dockerfile, HTTPS/SSE proxy configuration, and rollout behavior. GitHub Pages supports the static same-device game only. Its deployment workflow is manual; pushing this branch does not publish a release.

## Verify

```sh
npm run lint
npm run check:server
npm test
npm run build
```

`npm test` covers rules, authenticated HTTP/SSE rooms, 120 seeded simulations, real 3D models, animation lifecycles, and audio transitions. With Google Chrome installed and `npm run dev` running, `npm run test:browser` exercises the classic coins on the Woodland board across four variants, online play, viewport fit, and audio. `npm run test:release` builds and tests an isolated production service instead. Set `BROWSER_CHANNEL=chromium` after installing Playwright's bundled browser if needed.

CI runs the static checks, Node tests, and production browser suite. Browser testing uses Chrome/Chromium with emulated mobile/touch viewports; physical mobile performance remains part of public playtesting. See [3D verification](docs/3D_PIECES_TESTING.md) and [audio verification](docs/AUDIO.md).

See [player-flow end-to-end cases](docs/E2E_TEST_CASES.md) for automated coverage and the remaining real-provider, cross-platform, and hosted checks.

## Project structure

| Path | Responsibility |
| --- | --- |
| `shared/game.ts` | Pure rules, board graphs, variants, stable piece IDs |
| `server/index.ts` | Authoritative private rooms, validation, live snapshots, static serving |
| `src/Components/` | Setup, accessible board, 3D terrain and pieces |
| `src/lib/` | Models, motion, themes, audio, transport |
| `tests/` | Simulations, model/audio checks, browser and release suites |
| `public/` | Branding, cover artwork, rendered theme/piece previews |

See [architecture](ARCHITECTURE.md) for implementation contracts. The MVP adds shared identities and persistent matches while retaining a single realtime process. Public matchmaking, rankings, purchases, and social features remain deferred.

## Contributions and license

Read [CONTRIBUTING.md](CONTRIBUTING.md) before submitting an issue or pull request. **Copyright © 2025–2026 Dharmesh Hemaram. All rights reserved.** This is proprietary software with limited permission to develop and submit contributions under [LICENSE](LICENSE); general reuse, redistribution, separate hosting, and commercialization require written permission. Third-party dependencies retain their own licenses; browser notices are included in `public/third-party-notices.txt`.

The repository is currently public. [GitHub's platform terms permit viewing and forking public repositories](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/licensing-a-repository), even when a project has restrictive licensing. Those platform permissions do not make this project open source or grant general reuse rights.
