# Sare Bhare on Railway

Project: sare-bhare
Service: sare-bhare-api
Public backend: https://sare-bhare-api-production.up.railway.app
Game preview: https://sare-bhare-api-production.up.railway.app/sare-bhare/
Dashboard: https://railway.com/project/c6ad8dae-6cb0-4a0e-aa2d-7ed15567d201

The service uses the repository Dockerfile, one always-on instance in Amsterdam, and /api/health for a database-backed readiness check. Supabase remains the database and authentication provider. No Railway database or volume is required. Database connections use verify-full with server/certs/supabase-ca.crt.

Server credentials are stored as Railway service variables. Never commit .env or put DATABASE_URL into a VITE_ variable. The local upload respects .gitignore. The Docker image includes only runtime dependencies, built assets, shared rules and server files. The service runs as the node user.

## Frontend on GitHub Pages

Set repository Actions variables VITE_API_URL=https://sare-bhare-api-production.up.railway.app, VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY. These are public frontend configuration, not database secrets. The manual Pages workflow reads them during the build. Its public address is https://dharmesh-hemaram.github.io/sare-bhare/.

The backend allows the origin https://dharmesh-hemaram.github.io. In Supabase Auth URL Configuration, allow the exact Pages callback https://dharmesh-hemaram.github.io/sare-bhare/. Add the Railway preview URL as a callback only if testing email sign-in there. Keep local development callbacks separately. Use production SMTP for public email delivery; previous fresh-email tests hit the provider's sending limit.

## Deployment and operations

For a local-source deployment, run railway up with the exact service/project/environment selectors, or link this checkout to sare-bhare and select sare-bhare-api. CLI uploads deploy local source, including uncommitted files; a GitHub push alone does not update this service until GitHub source autodeployment is explicitly connected. Do not point it at the repository's old main branch before the game changes are pushed.

Keep one replica: live presence and SSE streams are process-local. Deployments interrupt live streams briefly; clients reconnect to committed database state. Retain the health check and TLS settings when changing variables. The service uses the existing workspace's usage billing; no plan upgrade was requested.
