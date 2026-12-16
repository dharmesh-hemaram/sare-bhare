# Publishing Sare Bhare

The complete game is one Node.js 24 service backed by Supabase PostgreSQL. It serves the built interface at `/sare-bhare/` and private online rooms at `/api/`. Use one continuously running instance with HTTPS. Apply the migration and configure the variables described in [backend setup](BACKEND.md) before production startup.

## Build and run

```sh
npm ci
npm run lint
npm run check:server
npm test
npm run build
NODE_ENV=production HOST=0.0.0.0 PORT=3001 npm start
```

The build needs development dependencies. If the host installs production dependencies only, run the build in a separate build stage or install with `npm ci --include=dev` before building. `tsx` is a runtime dependency and must remain installed. Production requires `DATABASE_URL`; standalone sign-in additionally requires Supabase Auth/provider configuration. Public Vite configuration must be present at build time.

For a hosting dashboard, use `npm ci --include=dev && npm run build` as the build command and `npm start` as the start command. Let the host set `PORT`; the server already respects it. Set `NODE_ENV=production` and `HOST=0.0.0.0`. Point health checks at `/api/health` (HTTP 200 with `{"ok":true}`). Root `/` redirects to `/sare-bhare/`.

## Container alternative

```sh
docker build -t sare-bhare:0.1.0 .
docker run --rm --init --env-file .env -p 3001:3001 --name sare-bhare sare-bhare:0.1.0
```

The image runs as an unprivileged user, includes a health check, and starts Node directly so shutdown signals reach the room server. A hosting platform may override `PORT`. The Docker daemon must be running to build it. Pass public `VITE_*` settings as Docker build arguments for sign-in/platform builds; server settings belong in runtime environment variables. Never pass the database URL or other secrets as build arguments.

## Routing and live connections

Serve both paths on the same HTTPS origin. Preserve the `/sare-bhare/` prefix and proxy `/api/` to the same instance. The frontend uses relative API requests by default; splitting origins requires a frontend `VITE_API_URL` and exact server `ALLOWED_ORIGINS`. This is necessary for CrazyGames and packaged clients. Configure `TRUSTED_PROXIES` with the actual proxy IPs/CIDRs; by default forwarded client addresses are ignored. Authenticated quotas are per player, while unauthenticated quotas depend on correctly resolved client IPs. Never enable blanket forwarding trust.

Online rooms use Server-Sent Events, not WebSockets. Disable proxy response buffering and caching for `/api/rooms/*/events`, and permit long-lived responses. The server sends a heartbeat every 20 seconds. For nginx, use `proxy_buffering off; proxy_cache off; proxy_read_timeout 75s;` for `/api/`. Avoid logging the query string on event requests because it carries a seat token. Keep the backend port private behind the HTTPS proxy when using your own server.

## Deployment behavior

Room state and match history live in PostgreSQL. One process supports at most 1,000 rooms; disconnected rooms expire after six hours while match archives remain. A restart disconnects clients, which reconnect to committed state. Do not enable multiple instances or autoscaling: presence and SSE connections remain process-local. A sleeping service interrupts matches. Same-device play remains independent of the backend.

The GitHub Pages workflow is manual and only publishes the static, same-device game. It cannot run private online rooms. Publishing the complete game needs the Node service above. No paid hosting, domain change, or deployment is triggered by pushing this branch.

## Verify a release

```sh
npm run test:release
```

This builds the app, starts an isolated production server on `127.0.0.1:3107`, waits for its health endpoint, runs 3D gameplay, online, theme, and audio browser checks, then shuts that server down. It leaves a running development server alone. It expects installed Google Chrome by default; `BROWSER_CHANNEL=chromium` uses a browser installed with `npx playwright install chromium`.

After deploying, open the public HTTPS URL from a phone and a computer on different networks. Create and join a room, make a mill and capture, refresh the original seat tab, finish a match, and accept a rematch. Confirm audio after enabling it, and check that no controls need page scrolling. `/api/health` alone does not prove live streams work through the public proxy.

To roll back, deploy a previous database-compatible Git commit and build it with its lockfile. This restarts live connections; committed state remains in PostgreSQL. Do not roll back to an in-memory-only backend without a migration/maintenance plan. Record the deployed commit and communicate restarts to active testers.

The remaining launch choices are the hosting account, service location, and public domain. The repository does not create hosting resources or make purchases.
