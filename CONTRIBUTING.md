# Contributing to Sare Bhare

Contributions are welcome through issues and pull requests in the [official repository](https://github.com/dharmesh-hemaram/sare-bhare). Dharmesh Hemaram maintains the project and decides which changes to accept. Read [LICENSE](LICENSE) before copying or modifying the project: it permits work for contributions, and reserves other reuse and distribution rights.

## Contributor terms

By intentionally submitting a contribution for inclusion in this project, you agree that:

- You created it, or have the authority to submit it under these terms. Identify third-party code, assets, licenses, and any required notices. Do not submit secrets, private information, or material with incompatible restrictions.
- You retain copyright in your original contribution and grant Dharmesh Hemaram a perpetual, irrevocable, worldwide, non-exclusive, transferable, sublicensable, royalty-free copyright license to use, reproduce, modify, prepare derivative works, display, perform, distribute, license, and commercialize it, in source or compiled form, under this license or other terms selected by the maintainer.
- To the extent you control patent claims necessarily infringed by your contribution, you grant Dharmesh Hemaram a perpetual, worldwide, non-exclusive, transferable, sublicensable, royalty-free patent license to make, use, sell, offer for sale, import, and otherwise transfer the contribution and the project containing it.
- You submit it without an expectation of payment or a requirement that it be accepted. You provide it as-is. No project ownership, maintainership, trademark rights, or permission to reuse the rest of the project is granted in return.

If you cannot agree, discuss the issue with the maintainer before submitting material. Existing third-party materials remain subject to their own licenses.

## Development

Use Node.js 24 or newer. Fork only for contributing, create a focused branch, and run:

```sh
npm ci
npm run dev
```

Open `http://localhost:5173/sare-bhare/`. Vite serves the interface; the Node server on port 3001 owns private online rooms. Browser storage is scoped to the origin, and online seat tokens belong to their original tabs.

Before proposing work, explain the problem in an issue for substantial rule, architecture, asset, or hosting changes. Small fixes can go directly into a pull request. Keep commits focused and describe the resulting player behavior.

## Keep the game consistent

- Preserve the documented Sare Bhare rules. All pieces have equal abilities. Skins and animations cannot change legal moves. Rule changes need explicit agreement.
- Keep authoritative rules in `shared/game.ts`; both local and online actions use them. Preserve stable stone IDs through moves.
- Keep all three screens usable without page scrolling. Test touch and keyboard controls, phone landscape, reduced motion, and WebGL fallback for interface changes.
- Keep theme, model, movement, and sound definitions separate from rules. Online sounds follow accepted snapshots; never play speculative or duplicate actions.
- Keep `/sare-bhare/` assets and `/api/` on the same origin. Do not expose seat tokens in screenshots or logs.

## Checks

```sh
npm run lint
npm run check:server
npm test
npm run build
```

For browser and online regression tests, install Google Chrome, run `npm run dev`, then `npm run test:browser` in another terminal. `npm run test:release` instead builds and starts an isolated production server and runs the browser suites against it. It uses port 3107 by default (`RELEASE_PORT` overrides it). Set `BROWSER_CHANNEL=chromium` after `npx playwright install chromium` to use Playwright's bundled browser. CI installs that browser automatically.

Test meaningful behavior and edge cases. UI-only changes need relevant viewport and interaction checks; rule changes need rule regression cases. Include screenshots for visual changes and explain any remaining limitation.

## Pull request contents

Describe the problem, the final behavior, and the checks you ran. Include relevant issue links and asset provenance. Confirm that you have read and agree to the contributor terms above. The maintainer reviews contributions before merging; contributors do not need direct access to the main branch.
