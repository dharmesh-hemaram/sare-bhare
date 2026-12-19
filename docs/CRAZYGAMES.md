# Sare Bhare on CrazyGames

## Submission draft

**Title**  Sare Bhare

**Category**  Board game · Strategy

**Short description**

Line up three stones to make a mill. Play against the computer, share one device or invite a friend online across four versions of this strategy game.

**Description**

Place a stone, block a line, or leave an opening to set a trap. In Sare Bhare, every stone moves the same way. What matters is where you put it.

Try a quick three-stone match, play on the compact six-stone board, master the original nine-stone game, or use the diagonal paths in the twelve-stone version. Play on a warm wooden board with classic stones, take back a move against the computer, and keep score across rematches.

**How to play**

Choose Computer, Same device or Online room. Host a private room and share the invite or six-character code with your friend. To join, select Online room and use the join link. Pick a board size and start the game. Take turns placing a stone on an empty point. Once both players have placed all their stones, select a stone and move it along one line to a neighboring empty point. You can never jump.

In the three-stone game, the first line of three wins. In the other versions, making a mill lets you remove any one opposing stone. Once placement is complete, reduce your opponent to two stones to win. A blocked player skips a turn. A full twelve-stone board with no capture left to resolve is a draw.

**Controls**

Click or tap to place, select, move or capture. On a keyboard, focus the board with Tab, move focus with the arrow keys and choose a point with Enter or Space. Escape clears your selection.

## Upload checklist for the owner

1. In the [CrazyGames Developer Portal](https://developer.crazygames.com/), create an HTML5 submission for Basic Launch. Upload only `Sare-Bhare-CrazyGames.zip` as game files. The entry file is `index.html` at the archive root.
2. Attach the three JPEG covers and two silent MP4 previews separately. Use the dimensions indicated by their filenames or aspect ratios. Use the text above for the listing. Enter the actual developer name and ownership details from the publishing account.
3. Test the hosted preview with both modes, including sound, mobile rotation, fullscreen, a computer reply and a two-player win. Verify the portal's QA results and review its terms before submitting.
4. Set the lobby size to two. The CrazyGames SDK v3 supplies display names, invites and room status. Online play uses guest sessions on Railway, without email sign-in or permanent CrazyGames account linking. Online names and match data go to the game server. Preferences and local matches stay on the device. No ads or purchases are included.

## Hosted QA gate

Before submission, confirm the game frame’s exact HTTPS origin in the CrazyGames private preview. Include that origin in Railway’s ALLOWED_ORIGINS while preserving the GitHub Pages origin. Do not use a wildcard. Verify the preview and eventual live host separately if they differ. Test the invite, manual code, move, capture, refresh, disconnect and rematch across two accounts on the hosted build. Local tests cannot verify the portal's networking permissions.

## Local multiplayer

Run `npm run preview:crazygames` after building. Open http://127.0.0.1:5190/sare-bhare/ in two separate browser profiles and join by code. Use localhost in place of 127.0.0.1 to load the official SDK in local mode. Temporary rooms disappear on server restart. Non-loopback hosts use the public Railway origin configured by scripts/crazygames.mjs.

## Rebuild from the checkout

Use Node 24+, zip, unzip and Chrome. Run `npm run test:crazygames` to build and test the archive under `dist-ssr/`. The script ignores local Vite environment settings. The normal GitHub Pages and Railway configuration remains separate.

For artwork, run the Vite client on port 5173, then `node scripts/crazy-covers.mjs`. For recorded gameplay serve `dist-ssr/crazygames/` locally, set GAME_URL to its URL ending with a slash, then run `node scripts/crazy-preview.mjs` with FFmpeg and ffprobe available. Store media is generated in `dist-ssr/store/`. Omit the raw takes directory when submitting.

See [launch requirements](https://docs.crazygames.com/requirements/intro/) and [cover and video requirements](https://docs.crazygames.com/requirements/game-covers/).
