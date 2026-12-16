# Player-flow end-to-end test cases

These are test cases for the current MVP, not a claim that every case has been
executed. Run `npm run test:release` for the production-build browser suite.
It uses an isolated server with **in-memory** storage. Email provider responses
in the browser suite are mocked; PostgreSQL persistence is covered separately
by `npm test`. Neither is a substitute for testing the hosted service.

**Status:** Automated means the described case is exercised in the referenced
browser test. Manual means it still requires end-to-end execution, including
cases where lower-level tests cover part of the behavior. Use isolated browser
profiles for different players, and test at both phone and desktop sizes.

## Entry and same-device play

| ID | Steps | Expected result | Status |
| --- | --- | --- | --- |
| ENTRY-01 | Open in a clean browser, choose Play as guest, then enter player names in setup. | Welcome offers sign-in or guest play without a name field; names appear at match setup. | Automated: `identity-flow.mjs`, `flows.mjs` |
| ENTRY-02 | Start a local match, edit the opponent’s name, cancel another edit, then reload. | Saved names return, canceled edits are discarded, and board, turn and history are unchanged. | Automated: `identity-flow.mjs` |
| LOCAL-01 | Select Same device and Three, start, place a stone, and refresh. | The same variant and placed stone are restored locally. | Automated: `flows.mjs` |
| LOCAL-02 | During a local match choose New game and start again. | A fresh board replaces the saved local match. | Automated: `flows.mjs` |
| LOCAL-03 | Play all four variants through placement, movement and the applicable capture or win. | Turn, legal moves, captures and results follow the selected variant's rules. | Automated with board fixtures: `pieces.mjs`; full natural playthrough: manual |
| LOCAL-04 | Play locally with the network disconnected and refresh. | Local play and saved state work when the application is already available offline; no online synchronization is implied. | Manual; offline app availability depends on how it was loaded/cached |
| UI-01 | Open rules, history and Board & stones; change appearance and mute sound. | Controls work without changing the game rules or board ownership. | Partially automated: `pieces.mjs`, `themes.mjs`, `audio.mjs`; rules/history: manual |

## Private rooms and live play

| ID | Steps | Expected result | Status |
| --- | --- | --- | --- |
| ROOM-01 | As a guest, select Online room, choose a variant and create a room. | Creator occupies Player 1; a six-character code is available; game waits for a second connection. | Automated: `flows.mjs` |
| ROOM-02 | In a separate browser profile, enter the code and join with a name. | Joiner occupies Player 2 and sees the host's variant and board. | Automated: `flows.mjs` |
| ROOM-03 | Open a copied invite link in a separate profile, enter a name and join. | The invite identifies the room; the player joins the available seat. | Manual |
| ROOM-04 | Enter a malformed code, then a valid-format nonexistent or expired code. | Joining is blocked with an appropriate validation or room-not-found message; no seat is created. | Manual |
| ROOM-05 | Fill both seats, then have a third different player join using the code. | Third player sees that the room already has two players; existing seats and game remain unchanged. | Automated: `flows.mjs` |
| ROOM-06 | With the host waiting, submit join at nearly the same time from two separate player profiles. | Exactly one obtains Player 2; the other is told the room is full. | Automated against in-memory server: `flows.mjs`; hosted PostgreSQL concurrency: manual |
| ROOM-07 | Join the same room from a second tab using the host's same account. | Existing Player 1 seat is recovered, not Player 2; old seat token is rejected. | Automated: `flows.mjs` |
| PLAY-01 | With two connected players, alternate legal placements and a mill/capture. | Both boards and turns reflect each accepted action; the capture resolves once. | Automated: `pieces.mjs` |
| PLAY-02 | Attempt to act on the other player's turn or play an illegal move. | No illegal state change occurs; the other player's turn remains authoritative. | Automated browser wrong-turn check: `pieces.mjs`; server validation: `server/index.test.ts` |
| PLAY-03 | Lose the response to a committed move and retry with the same request ID. | The committed move is acknowledged without a second move; a different action with that ID is rejected. | PostgreSQL HTTP integration: `server/storage.test.ts`; browser/network fault: manual |
| PLAY-04 | On an out-of-date board, attempt a move after the opponent's action. | Server rejects the stale revision; client requests the current snapshot. | Server check: `server/index.test.ts`; browser race: manual |
| END-01 | Finish a match by the variant's win or draw condition. | Both players see the same result and can no longer make moves. | Server/rules tests cover results; two-browser end-to-end: manual |
| END-02 | While both players are connected, confirm resignation. | Opponent wins and both boards show the result. | Automated: `pieces.mjs` |
| END-03 | After a finished match, one player requests a rematch, then the other accepts. | One vote alone waits; both votes start a new match in the same room and variant. | Automated: `pieces.mjs` |
| END-04 | After the match, only one player requests a rematch or the other disconnects. | No new match starts until both have agreed and are connected. | Manual |

## Disconnect, restore and expiry

| ID | Steps | Expected result | Status |
| --- | --- | --- | --- |
| REC-01 | Refresh a connected player's original tab after a move. | The same seat and committed board are restored. | Automated: `flows.mjs`, `pieces.mjs` |
| REC-02 | Close one player's connection during a match. | Other player sees a waiting state and cannot move; occupied seat is not offered to a third player. | Pause automated: `flows.mjs`; third-player check after disconnect: manual |
| REC-03 | Restore the disconnected player's original tab or session. | Both players see the committed board and can continue when connected. | Refresh automated: `flows.mjs`; extended network interruption: manual |
| REC-04 | When the opponent is disconnected, choose Leave room. | Player returns to setup without an automatic win or releasing the opponent's seat. | Manual |
| REC-05 | Sign in on a second device with the same identity, choose Account > Find my rooms, and resume. | The same seat and latest board return; old seat connection/token is invalidated. | Manual with real provider; guest linking/recovery partially automated: `accounts.mjs` |
| REC-06 | Keep both players disconnected for more than six hours of inactivity; try the old room code. | Room is no longer available; archived match data remains when PostgreSQL is configured. | Manual hosted test; storage cleanup integration: `server/storage.test.ts` |
| REC-07 | Restart the server with PostgreSQL configured, then return to an unexpired room. Repeat with in-memory storage. | PostgreSQL restores committed room state; in-memory storage loses rooms and sessions. | PostgreSQL storage recreation: `server/storage.test.ts`; hosted browser restart: manual |

## Accounts and linking

| ID | Steps | Expected result | Status |
| --- | --- | --- | --- |
| AUTH-01 | With email configured, request a sign-in link and open it in a new tab in the same browser. | Sign-in succeeds and Account shows the signed-in player. | Automated with mocked provider/API: `email.mjs`; real delivery: manual |
| AUTH-02 | Open the sign-in link in a different browser or use an expired link. | Sign-in is not silently accepted; an actionable error is shown. | Missing verifier automated with mocked provider: `email.mjs`; real expiry: manual |
| AUTH-03 | Sign in on another device with the same email, then find and resume an active room. | The same player identity and room are recovered. | Manual with real provider |
| AUTH-04 | Play as a guest, then sign in to a separate, unlinked account. | Guest history is not silently merged into that account. | Manual |
| AUTH-05 | Sign out while playing; try the old room credential and inspect another device's session. | Signed-out device loses room access and streams; a separate device session remains valid. | Server integration: `server/index.test.ts`; real-provider browser flow: manual |
| AUTH-06 | Let a device session expire, then try room access; sign in again if the identity is recoverable. | Expired session is rejected; signed-in identity can recover an unexpired room. | Storage integration: `server/storage.test.ts`; real-provider browser flow: manual |
| LINK-01 | On source create a linking code; on a fresh destination enter it; source checks destination and confirms. | Destination obtains the source player identity and can recover the source room. | Automated guest linking with API-assisted recovery: `accounts.mjs`; registered cross-device flow: manual |
| LINK-02 | Claim a code without source confirmation. | Accounts remain separate and destination cannot recover source's seat. | Server integration: `server/index.test.ts`; browser flow: manual |
| LINK-03 | Enter an invalid, expired or already used linking code. | Claim is rejected; no identities or histories are transferred. | Expiry/single-use storage integration: `server/storage.test.ts`; browser flow: manual |
| LINK-04 | Attempt to link a destination that already has match history, then confirm. | Merge is rejected and both accounts retain their own histories. | Server integration: `server/index.test.ts`; browser flow: manual |
| LINK-05 | Cancel the platform consent prompt during CrazyGames linking. | Linking does not proceed or transfer identity. | Manual in CrazyGames environment |

## Platform and operational checks

| ID | Steps | Expected result | Status |
| --- | --- | --- | --- |
| PLATFORM-01 | In the CrazyGames basic build, create and join a guest room. | Guests can play without a CrazyGames sign-in prompt. | Manual in CrazyGames preview |
| PLATFORM-02 | With CrazyGames accounts enabled, sign in, link a fresh standalone identity, then recover the room on standalone. | Consent is requested, linked identities resolve to one player, and the same seat can be recovered. | Manual in CrazyGames preview with configured backend |
| PLATFORM-03 | Create a room on one platform and enter its code on the other. | The second player joins the same room if both builds use the same backend. | Manual with both deployed builds |
| PLATFORM-04 | Open a room invite, play, disconnect and reconnect on a supported mobile browser and desktop browser. | Room and committed moves synchronize, and the layout remains usable. | Browser viewport emulation: `pieces.mjs`; physical devices: manual |
| PLATFORM-05 | Test standalone native mobile/desktop packaging, authentication redirects and credential storage. | Applicable only after native wrappers and secure authentication/storage support exist. | Blocked: native wrappers not implemented |
| OPS-01 | Take the backend offline during room creation or a move; restore it. | An error or reconnect state is visible; committed state is recovered without applying a move twice. | Manual hosted fault test; retry integration: `server/storage.test.ts` |
| OPS-02 | Test actual reverse-proxy forwarding and database interruption on the selected host. | Per-player limits remain isolated, client addresses honor only configured trusted proxies, and service recovers according to deployment configuration. | Manual hosted test; isolated server checks: `server/index.test.ts`, `server/storage.test.ts` |

Google/Apple login, public matchmaking, spectators, social features, ratings,
account deletion and purchases are not current MVP flows and have no release
acceptance cases here.
