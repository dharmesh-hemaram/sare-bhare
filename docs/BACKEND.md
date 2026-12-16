# Multiplayer MVP

Sare Bhare uses one authoritative Node.js service and Supabase PostgreSQL. The
existing TypeScript rules engine remains the source of legal game transitions.
Supabase Auth supplies standalone email magic-link sign-in. Google and Apple are deferred and hidden in the interface. CrazyGames
tokens are verified independently by Node and mapped to the same internal player
IDs. Neither the browser nor Supabase Realtime writes game state.

## Local development

`npm ci` and `npm run dev` work without any external accounts. With no
`DATABASE_URL`, storage is explicitly temporary: restarting loses players, rooms,
and sessions. Same-device games still save in the browser and work offline.

Copy `.env.example` to `.env`, fill in configuration locally, and restart both
development processes after changes. Node and Vite load this file. Never commit
it or paste database credentials into chat. No secret/service-role key belongs
in a variable beginning with `VITE_`.

`npm test` includes an isolated embedded PostgreSQL database. It applies the
actual migration and exercises persistence, rollback, identity linking,
notification acknowledgement, and denied browser database access. The test
database is removed afterward; Docker and a running Supabase project are not
required. Embedded PostgreSQL is not a multi-instance load test.

## Create Supabase

1. Create a Supabase project in a region near the intended players and Node host.
2. Apply `supabase/migrations/202612160001_mvp.sql` once using the SQL editor or
   the Supabase CLI migration workflow. These tables have RLS enabled, no client
   policies, and no grants to `anon` or `authenticated`.
3. Obtain a direct or **session-pooler** PostgreSQL connection string. Set
   `DATABASE_URL` on Node. Use TLS with certificate verification for public
   connections; configure the provider CA where required. Do not disable TLS
   certificate validation. Node uses transactions and session-level connections.
4. Set `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` on Node. Set the corresponding
   `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` for the frontend build.
   The publishable key is public; the database URL is secret.
5. In Auth, set the site URL and allow the exact callback URLs, including
   `http://localhost:5173/sare-bhare/` for development and the deployed standalone
   `/sare-bhare/` URL.
6. Keep Google and Apple disabled for the email-only release.
7. Enable email authentication and configure a production SMTP provider. Keep
   the email templates' `{{ .ConfirmationURL }}` link. The interface requests a
   magic link, not an email code. It supplies the exact current `/sare-bhare/`
   URL as `emailRedirectTo`; allow that URL in Auth > URL Configuration. For
   development use `http://localhost:5173/sare-bhare/`; add the exact public HTTPS
   game URL for production. Request and open the link in the same browser, which
   retains the PKCE verifier. A new tab in that browser works.

OAuth uses PKCE. The Supabase session is exchanged for a seven-day opaque game
session. Only hashes of game/seat credentials are stored in PostgreSQL. OAuth
provider configuration and email delivery still need end-to-end verification
against the real project. Mobile wrappers need their own supported auth redirect
and secure credential storage integrations before a native release.

## Accounts and linking

Open **Account** for email sign-in. After sign-in it shows the player, saved-room recovery, and sign-out. Guest sessions retain the simple sign-in form. Open the separate **Settings** screen for device/platform linking. Online guests also receive backend player IDs. Guest identity is
recoverable only while a device session survives or after explicitly linking a
recoverable identity. A player ID or room code is not an account credential.

To keep a guest's existing games, link a fresh registered account from another
device before discarding the guest session; signing in to a separate existing
account does not silently merge histories.

1. On the source device, open **Settings** and create a linking code.
2. On the fresh destination account/device, open **Settings > Enter linking code**.
3. On the source device, check the destination, verify its displayed ID, and
   explicitly confirm it.
4. On the signed-in destination, open **Account > Find my rooms** to refresh the canonical player,
   then resume the source room.

Codes expire after five minutes, are stored hashed, and can be claimed/consumed
only once. The destination cannot have any match history. Confirmation transfers
its verified identities and sessions to the source, preserving the source's
games. Established-account merging is intentionally not supported.

Recovering an occupied seat requires a valid player session, not merely its room
code. Recovery rotates the seat token; old tokens cannot submit more moves.
Each room credential is bound to its issuing device session. Sign-out revokes
that session, denies its room reads/actions/rematches, and closes all of its
live streams. Other devices' sessions and rooms remain authorized. Expired
sessions are also rejected; heartbeat checks close their streams. Existing
account-bound seats without a session binding must be rejoined from Account.
Sign-out does not delete the account.
Account deletion, friends, ratings, chat, purchases, and cloud cosmetic
preferences are not part of this MVP.

## CrazyGames builds

Set `VITE_PLATFORM=crazygames` and the public `VITE_API_URL` to the Node origin
before building. Add the actual game-frame origins to Node's `ALLOWED_ORIGINS`
(comma-separated exact origins). Test through the CrazyGames preview tool; do
not assume the parent page and game iframe have the same origin.

For Basic Launch keep `VITE_CRAZYGAMES_ACCOUNTS=false`: no external sign-in buttons
appear in this build and guests can play. For Full Implementation, set it to
`true` and configure `CRAZYGAMES_GAME_ID` on Node. Signed-in CrazyGames users are
resolved at launch and when the SDK reports a sign-in. Node checks RS256
signatures, expiry, and the matching game ID before accepting identity.

The adapter initializes the SDK, reports gameplay start/stop, creates SDK invite
links, reads incoming `roomId` invites, and shows/hides the invite button.
Account linking uses the SDK consent prompt. It is an import/export operation,
not an external login screen inside CrazyGames.

SDK integration requires platform QA before publication. Current room-status,
instant-multiplayer, and audio-setting requirements must also be completed and
verified for the intended Full Launch eligibility; this local MVP is not a claim
of CrazyGames launch certification.

## Data and synchronization

`game_players`, `game_identities`, and `game_sessions` separate permanent player
ownership from provider identities and device credentials. `game_links` handles
explicit linking. `game_rooms` stores the live aggregate; `game_matches` retains
versioned state/history after room expiry or rematch; `game_actions` stores typed
accepted commands. `game_outbox` holds notifications until delivered.

Each mutation locks the room in a PostgreSQL transaction, verifies the seat and
revision, applies rules, and commits state/action/notification together. Clients
send a UUID request ID and current match ID. Retrying the same command cannot
apply it twice; reusing an ID for a different action is rejected. Clients retry a
network-uncertain command once with its original ID, not a new move.
Retry validation compares action fields independently of JSONB property order,
including after a server restart or player disconnect.

Realtime uses HTTP actions and an authenticated fetch-based SSE stream. The
stream sends a complete snapshot at connection and after changes. Older
revisions are ignored; a stale-action rejection triggers a snapshot fetch.
Disconnected players pause the game, including while mobile apps are suspended.
Reconnect restores committed state, not speculative offline moves.

Rematches keep the room and variant, require both votes, create a separate
match ID, and advance revisions. There are no automatic disconnect forfeits,
clocks, repetition draws, or rule changes.

Disconnected rooms expire after six hours of inactivity. Match archives survive.
Sessions expire after seven days and must then be recovered through sign-in.
Guest/archived-data retention and account deletion policies should be decided
before a public release.

## Node hosting

An always-on Render Docker service is a suitable first option; another
continuously running Node/container host works too. Use the included Dockerfile,
set the server environment variables in the host dashboard, and expose HTTPS.
Run **one instance**. Presence and connections are process-local; the PostgreSQL
transaction boundary alone does not make multi-instance realtime safe.

Health checks query `game_rooms`, so a missing migration or unavailable database
fails health. Disable SSE proxy buffering/cache and permit long-lived responses.
The current frontend sends seat credentials in the Authorization header.
Legacy event query tokens are still accepted for compatibility and must not be
logged. Idle PostgreSQL pool errors are logged without connection details and
do not become unhandled EventEmitter errors; the pool can replace failed clients.

Rate limits are process-local. Validated account and seat writes share a
per-player bucket (120/minute, or 10/minute for linking), so users behind the
same proxy do not throttle one another and switching sessions cannot reset a
player's quota. Guest creation, identity exchange, and invalid authentication
use client-IP buckets.

Set `TRUSTED_PROXIES` to the exact IPs/CIDRs of your host's actual proxy hops.
The default trusts no proxy and ignores `X-Forwarded-For`. With explicit trust,
addresses are walked from the socket toward the client and stop at the first
untrusted hop; arbitrary leftmost values are not accepted as client identity.
Do not use blanket trust or assume every private address is your proxy.
Confirm the host's proxy topology and test forwarded addresses before launch.
Edge rate limiting remains useful but does not replace this configuration.

Production startup refuses missing database configuration. The release browser
test explicitly opts into temporary storage with `ALLOW_EPHEMERAL_STORAGE=true`;
do not enable that on a durable deployment. Vite variables are build-time
settings; changing them requires a new frontend build.

No hosting account, Supabase project, paid resource, OAuth provider, or deployment
is created by these repository changes.

## Verified TLS and configuration reload

The official public Supabase CA is bundled at `server/certs/supabase-ca.crt`.
Append `?sslmode=verify-full&sslrootcert=server/certs/supabase-ca.crt` to the
session-pooler DATABASE_URL (use `&` when parameters already exist). Run from the
repository root. The Docker runtime copies server/ into /app/server, so the same
relative certificate path works there. Never disable certificate verification.

After editing .env, restart both development processes with `npm run dev`.
Vite reloads .env automatically, but the Node watcher does not reload it merely
because the file changed. If Node was started before the Supabase server settings
were added, sign-in can report that it is unconfigured even when the frontend
has the public key. Production must receive SUPABASE_URL and
SUPABASE_PUBLISHABLE_KEY at runtime as well as VITE_* values at build time.

`npm run test:email` uses intercepted provider responses to verify the real
Supabase SDK's PKCE challenge, callback exchange in a new tab, game-session
restoration, and wrong-browser errors. It sends no email. A real mailbox and the
public deployment's allowed callback URL still need a final delivery test.
