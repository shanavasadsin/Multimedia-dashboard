# Design Hub Team Workspace — Vercel source export

This is the MULTIMEDIA HUB / Design Hub Team Workspace codebase from published Site version **59**, source commit `ab007bcc6298446d0432bb5cd8df008e6d566a8f`. The live Site was not edited, deployed, or republished.

## What is included

- All original design, markup, source CSS, JavaScript, trial workspace, Worker business logic, exact SQL migrations, and existing tests.
- Existing dashboard, departments and combined view, employee/team permissions, assignment/date/status controls, notifications, extra work, gallery, multi-file submission, chat/voice messages, monthly targets/reports and PDF export.
- An independent Vercel Node.js entry point and Cloudflare D1/R2 compatibility adapters; no third-party npm packages are necessary.
- Original frontend entry before the hosting-specific adjustments in `original-hosting/web/live/app.js`; original hosting metadata is in `original-hosting/hosting.json`.
- Generated worker bundle at `dist/server/index.js`; regenerate from source with `npm run build`.
- `package.json`, lockfile, `vercel.json`, `.env.example`, test scripts and database initialization command.

## Deployment: start here

1. Extract the ZIP and upload the contents of the project folder to a private Git repository. Do not upload any real environment variables or private backups.
2. In Cloudflare, create a D1 database and an R2 object bucket (private; do not enable public access). Create a scoped Cloudflare API token with D1 Write permission, and R2 S3 credentials with read/write access to the selected bucket.
3. Configure a Google OAuth web application via Google Cloud Console. Add the production callback URL `https://YOUR-VERCEL-DOMAIN/auth/callback` under **Authorized redirect URIs**. For local development also add `http://localhost:3000/auth/callback`. Configure Google OAuth consent/access for your intended users. The employee's verified Google email must match their configured workspace email. This replaces the ChatGPT-host-only sign-in mechanism; it does not change the app's role model.
4. Copy `.env.example` to `.env.local`. Fill in the variables for local development. Set `APP_ORIGIN=http://localhost:3000` for local use, or the exact HTTPS production origin in Vercel. Run `npm ci`, then `npm run db:init` to apply the two original SQL migrations (create-if-not-exists, no destructive reset). Alternatively apply the SQL in `drizzle/0000_design_hub.sql` followed by `drizzle/0001_chat_messages.sql` in the D1 console.
5. In Vercel, import the repository. Select framework **Other**, Node.js 24.x, repository root, and use the committed `vercel.json`. Add all required environment variables to the intended environment. Do not expose secrets as publicly prefixed variables. Use the canonical production domain as `APP_ORIGIN`, without a trailing slash. Deploy.
6. Set a lifecycle expiration rule on the R2 prefix `portable-stage/` (e.g. expire after one day), leaving all other object prefixes untouched. This cleans interrupted uploads. No browser-facing R2 credentials or CORS settings are needed.
7. Open the deployed URL, sign in using the configured owner Google email, and set up employee/incharge emails in Settings. Share `/employee/` with employees. Verify permissions, image upload, carousel upload, PDF export, and chat/voice using real test accounts before inviting the whole team.

## Environment variables

| Variable | Purpose |
|---|---|
| APP_ORIGIN | Exact HTTPS production origin (or localhost for local dev) |
| AUTH_SECRET | Random secret at least 32 characters; use 48 random bytes encoded in hex |
| GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET | Google OAuth Web application credentials |
| DESIGN_HUB_OWNER_EMAIL | Verified email of the primary management account |
| DESIGN_HUB_ADDITIONAL_ADMIN_EMAILS | Optional comma-separated additional manager emails |
| CF_ACCOUNT_ID | Cloudflare account containing D1 |
| CF_D1_DATABASE_ID | D1 database UUID |
| CF_D1_API_TOKEN | Private Cloudflare token with D1 write permissions |
| R2_ACCOUNT_ID | Optional; defaults to CF_ACCOUNT_ID |
| R2_BUCKET | Private R2 bucket name |
| R2_ACCESS_KEY_ID / R2_SECRET_ACCESS_KEY | Private S3 API credentials for that R2 bucket |

Generate the signing secret with:
```sh
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

## Database and existing workspace data

The original data structure has not been migrated to a different schema. D1 stores `workspace_state` (single revisioned JSON document with the teams, people, work assignments, submission metadata, targets, etc.) and `chat_messages` (relational message history). R2 stores private uploaded binaries. Original migrations are included without changes. The source still contains original demo seed logic, so a fresh empty database initializes demo records, **not the current live records**.

This is a **source-code and schema export**, not a live-data backup. No real employee emails, live DB rows, actual gallery files, credentials, private chat history, or production signing secrets were exported as database contents. If you separately obtain an authorized SQL/data backup, restore both tables to the new D1 database before using it, preserving primary keys, revision values and JSON exactly. Copy the corresponding R2 objects with their original keys (including reference, submission and chat files). Incomplete file migration will result in missing previews/downloads. Keep both backups synchronized and private. Never overwrite any existing production data without confirming the backup and destination.

## Hosting adaptation

- Original Worker `worker/index.js` and schema are unchanged. Vercel's Web Request/Response handler is `api/router.js`. `portable/storage.js` maps D1 binding operations to Cloudflare REST and R2 binding operations to signed S3 requests.
- Auth uses OAuth authorization code with PKCE, verified email, signed expiring HttpOnly session cookies, and rejects spoofed ChatGPT identity headers. Existing email-based roles are enforced by the original Worker. `APP_ORIGIN` is the canonical origin.
- Vercel has a request payload limit. Files of 3 MiB or more are sent as 2 MiB parts and reassembled privately on the server before invoking the original multipart Worker logic. Same 20 MiB combined file limit, same metadata and stored final file keys. A private R2 lifecycle rule removes orphaned staging parts; finalization cleans up completed staging. Streaming file responses preserve the Worker range/preview behavior. Real-service limits, network reliability, D1 API rate limits and max function duration still apply.
- Original design/CSS and business logic remain intact; the only live frontend source alterations are the sign-in wording/routes and large-file transport. The original app.js is included for reference. The original trial is still owner-only.

## Commands
```sh
npm ci
npm run build
npm test
npm run db:init
npm run dev
```
`npm test` rebuilds and runs the original comprehensive regressions plus mock tests for the portable storage, authentication, routing and chunked upload. See `test-results.txt`. The export has not been deployed to a real Vercel account or tested with real Google/Cloudflare credentials. Finish deployment setup and test against your own services.

## References
- Vercel Node.js functions: https://vercel.com/docs/functions/runtimes/node-js
- Vercel function limits: https://vercel.com/docs/functions/limitations
- Cloudflare D1 REST: https://developers.cloudflare.com/d1/best-practices/query-d1/
- Cloudflare R2 S3 API: https://developers.cloudflare.com/r2/api/s3/
- Google OAuth: https://developers.google.com/identity/protocols/oauth2/web-server
