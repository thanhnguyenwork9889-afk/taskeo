# Zest Desk

[![CI](https://github.com/thanhnguyenwork9889-afk/taskeo/actions/workflows/ci.yml/badge.svg?branch=develop)](https://github.com/thanhnguyenwork9889-afk/taskeo/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Zest Desk is a self-hostable personal workspace on top of Google Workspace. It brings your tasks, Drive documents, calendar and unread mail together on one Today page, organised as **Space → Project → Task**.

The interface is in Vietnamese; the code and documentation are in English.

![Zest Desk overview page in demo mode, with sample data](.github/assets/overview.png)

**Contents:** [Features](#features) · [Quick start](#quick-start) · [Full setup](#full-setup) · [Configuration](#configuration) · [Commands](#commands) · [Architecture](#architecture) · [Testing](#testing) · [Database migrations](#database-migrations) · [Deployment](#deployment) · [Security](#security) · [Limits](#limits) · [Contributing](#contributing)

## Features

- **Spaces, projects and tasks** with status, priority, due dates and filters
- **Today page** with a timeline of the day's events, tasks grouped into overdue, today, upcoming and undated, recent documents, the unread mail count and a chart of tasks done in the last 7 days
- **Task board** (Kanban, with finished tasks collapsed) and list view, filtered by space; documents filtered by type
- **Google Drive**: a folder per space and project; create Docs, Sheets and Slides; attach existing files with Google Picker
- **Google Calendar**: day, week and month views, and optional sync of task due dates to your calendar
- **Gmail**: unread count only; the app cannot read subjects or messages
- **Search** across tasks, projects, spaces and Drive file names with <kbd>Ctrl</kbd>+<kbd>K</kbd>
- **Installable** as an app on phones and desktops (PWA)
- **Demo mode** with sample data: no account, database or configuration needed

Google permissions are requested step by step. Drive is offered on the sign-in page, where you can untick it; Calendar and Gmail are requested only when you turn them on.

**Built with** Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, PostgreSQL with Prisma 6, Auth.js 5, TanStack Query 5, Zod 4 and Vitest.

## Quick start

You need [Node.js](https://nodejs.org) 24.

```bash
git clone https://github.com/thanhnguyenwork9889-afk/taskeo.git
cd taskeo
npm install
npm run dev
```

Open http://localhost:3000. Without a `.env.local` file the app runs in demo mode: sample data, stored in your browser, with no sign-in.

## Full setup

To sign in with Google and store real data you need a PostgreSQL database and a Google Cloud project.

### 1. Database

Create a PostgreSQL database for development. [Neon](https://neon.tech) is what this project is tested with, and its free plan is enough. Copy two connection strings:

- `DATABASE_URL`: pooled connection, used by the app
- `DIRECT_URL`: direct connection, used by Prisma for migrations

Use a separate database for production.

### 2. Google Cloud

1. Create a project and enable the **Google Drive API**, **Google Calendar API** and **Gmail API**. Also enable the **Google Picker API** if you want to attach existing Drive files.
2. Configure the **OAuth consent screen** (External) and add these scopes:

   | Scope | Used for |
   |---|---|
   | `drive.file` | Files the app creates or that you pick; no access to the rest of your Drive |
   | `calendar.readonly` | Showing your calendar |
   | `calendar.events` | Writing task due dates to your calendar |
   | `gmail.labels` | Unread count |

   While the consent screen is in *Testing*, only the test users you add can sign in, and refresh tokens expire after 7 days. For *In production*, the app already includes the `/privacy` and `/terms` pages Google asks for; review their content for your own instance.
3. Create an **OAuth client ID** of type *Web application* with the redirect URI `http://localhost:3000/api/auth/callback/google`.
4. Optional, for Picker: create an API key restricted to the Google Picker API and to the HTTP referrer `http://localhost:3000/*`. The key is sent to the browser, so do not skip the restrictions.

### 3. Environment variables

Copy the template and fill it in. Each variable is explained in the file.

```bash
cp .env.example .env.local
```

### 4. Create the tables and run

```bash
npm run db:migrate
npm run dev
```

Sign in with a Google account that you added as a test user.

## Configuration

These five variables turn on real mode, and all of them are required together:

| Variable | Value |
|---|---|
| `DATABASE_URL` | Pooled PostgreSQL connection string |
| `AUTH_SECRET` | Run `npx auth secret` |
| `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` | The OAuth client |
| `TOKEN_ENCRYPTION_KEY` | 32 random bytes in base64: `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"` |

The others:

| Variable | Purpose |
|---|---|
| `DIRECT_URL` | Direct PostgreSQL connection for migrations |
| `NEXT_PUBLIC_APP_ENV` | `development` or `production`; set it explicitly |
| `GOOGLE_PICKER_API_KEY`, `GOOGLE_CLOUD_PROJECT_NUMBER` | Optional: Google Picker |
| `NEXT_PUBLIC_SENTRY_DSN`, `SENTRY_AUTH_TOKEN` | Optional: error monitoring and source maps |
| `TOKEN_ENCRYPTION_KEY_PREVIOUS`, `TOKEN_REJECT_LEGACY_V1` | Only for [key rotation](#rotating-the-encryption-key) |

The app picks one of three modes from what it finds:

| Mode | When | Behaviour |
|---|---|---|
| `demo` | `npm run dev` with none of the five variables | Sample data in the browser, no sign-in |
| `configured` | All five are set | Google sign-in, database and Google features |
| `misconfigured` | Only some are set, or any is missing in production | Access is blocked; it never falls back to demo |

`NEXT_PUBLIC_*` values are embedded at build time, so rebuild or redeploy after changing them.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Start the development server |
| `npm run build` / `npm start` | Build and run for production |
| `npm run typecheck` | Check types |
| `npm run lint` | Run ESLint, including the layer rules below |
| `npm test` | Run all tests |
| `npm run db:migrate` | Create and apply migrations on the development database |
| `npm run db:status` / `npm run db:studio` | Show migration status / browse the development database |
| `npm run db:check` | Check migrations for destructive statements (no database needed) |
| `npm run db:deploy` | Apply migrations; reads `DATABASE_URL` and `DIRECT_URL` from the shell, not from `.env.local` |

## Architecture

```
src/
  app/        Routing: pages, layouts, API routes. Kept thin
  modules/    One folder per domain: tasks, spaces, projects, docs, calendar, gmail, search…
  core/       Infrastructure: env, database, auth, encryption, HTTP, Google clients
  shared/     UI components, types, schemas, constants and pure functions used by several modules
  test/       Test helpers
prisma/       Database schema and migrations
scripts/      Build and operations scripts
```

- Imports go one way: `app → modules → core, shared`. ESLint enforces it.
- A module is used only through its `index.ts` (safe for the browser) or `server.ts` (server only).
- API routes check the session, validate input with Zod, then load the module's `server.ts` with a dynamic `import()`, so that demo mode never loads Prisma. Responses have the shape `{ data, error }`.
- The UI reads data with `useWorkspace()` and writes with `useWorkspaceActions()`. The same components run on the API in real mode and on local storage in demo mode.

## Testing

`npm test` runs two Vitest projects, chosen by file extension:

| Files | Environment | For |
|---|---|---|
| `*.test.ts` | Node | Logic, queries, API routes, with mocked database and Google |
| `*.test.tsx` | jsdom | Components and hooks |

- Inside `src/`, tests live in the `tests/` folder of the area they cover, not next to the code.
- Do not give a `.test.ts` and a `.test.tsx` in the same folder the same base name: TypeScript silently skips the second one. Name the second `*.hook.test.tsx`, for example.
- In component tests, use 401 or 403 for query error cases. Queries retry on 500, which makes the test flaky.
- The time zone is pinned to `Asia/Tokyo`, on purpose different from the app default. Test time-zone logic in more than one zone.

CI runs type check, lint, migration check, tests and build on every pull request and every push to `develop`.

## Database migrations

During a deploy or a rollback, old code runs against the new schema. Every migration therefore follows **add first, remove later**:

- Add tables, nullable columns, columns with a default and indexes freely.
- To rename or change the type of a column, add a new one, copy the data and switch the code. Drop the old column in a later release.
- Drop a table or column only after a release that no longer uses it.

`npm run db:check` blocks destructive statements. When one is intended, add this line to `migration.sql` before applying it anywhere:

```sql
-- taskeo:allow-destructive drop_column: no code has read this column since the last release
```

The check cannot see problems caused by existing data, such as duplicates that break a new unique index. Query for those before you deploy.

## Deployment

Production needs its own database, OAuth client, `AUTH_SECRET` and `TOKEN_ENCRYPTION_KEY`. Add `https://<your domain>/api/auth/callback/google` as a redirect URI, and serve the app over HTTPS.

### Vercel and Neon

This is the setup the project runs on.

1. Import the repository in Vercel. `vercel.json` sets the build command and deploys only the `main` branch; change its `regions` to one near your database.
2. Add the variables from [`.env.production.example`](.env.production.example) to the *Production* environment only, and mark the secrets as *Sensitive*.
3. Deploy. A production build checks the migrations, applies them, then builds the app. If a migration fails, the previous version stays online.

### Docker and Traefik

The compose file runs the app, PostgreSQL, migrations and a daily backup. You need Docker and a running Traefik with an external network named `traefik_proxy` and an entrypoint named `https`. It has been tested locally, not yet on a real server.

```bash
cp .env.docker.example .env.docker    # then fill it in
docker compose --env-file .env.docker up -d --build
```

- Locally, map `taskeo.local.dev` to `127.0.0.1` in your hosts file and open https://taskeo.local.dev.
- On a server, also use `docker-compose.prod.yml`, which requests a certificate through Traefik's `letsencrypt` resolver:

  ```bash
  docker compose --env-file .env.docker -f docker-compose.yml -f docker-compose.prod.yml up -d --build
  ```

- The `backup` service dumps the database every day at `BACKUP_HOUR` (UTC) and keeps `BACKUP_KEEP_DAYS` days in the `db-backups` volume. To restore, which overwrites the current database (`-d` is your `DB_NAME`):

  ```bash
  docker compose --env-file .env.docker exec backup ls /backups
  docker compose --env-file .env.docker stop app
  docker compose --env-file .env.docker exec backup pg_restore --clean --if-exists --no-owner --exit-on-error --single-transaction -d taskeo /backups/<file>.dump
  docker compose --env-file .env.docker start app
  ```

- `docker compose down -v` deletes the database **and** its backups. Set `BACKUP_REMOTE` to copy backups to other storage with rclone, and keep `.env.docker` somewhere safe: without `TOKEN_ENCRYPTION_KEY`, the Google tokens in a backup are unusable.

`.github/workflows/deploy.yml` can build the images and deploy them over SSH on every push to `main`. It is off until you set the repository variable `DEPLOY_ENABLED` to `true` and add the `VPS_*` secrets the workflow uses. The server must already have a filled-in `.env.docker` in the deploy folder: `~/taskeo`, or the path in the `VPS_PATH` variable.

### Other Node.js servers

This path is not tested. With the production variables set in the shell:

```bash
npm ci
npm run db:check && npm run db:deploy
npm run build
npm start
```

Run it behind an HTTPS reverse proxy. If Auth.js reports `UntrustedHost`, set `AUTH_TRUST_HOST=true`.

## Security

- Google tokens are encrypted with AES-256-GCM before they are stored, and each one is bound to its user and account.
- Tokens stay on the server, with one exception: Google Picker runs in the browser, so opening it sends a short-lived access token there. Google cannot narrow a token once issued, so it carries every permission you have granted to the app.
- Every query is limited to the signed-in user. Another user's record looks like it does not exist.
- Requests that change data must come from the app's own origin.
- Missing configuration blocks access instead of opening it.

Found a vulnerability? See [SECURITY.md](SECURITY.md).

### Rotating the encryption key

Keep `TOKEN_ENCRYPTION_KEY` in a password manager. If you lose it, users have to reconnect Google. To replace it without that:

1. Set `TOKEN_ENCRYPTION_KEY_PREVIOUS` to the old key and `TOKEN_ENCRYPTION_KEY` to a new one, then redeploy. The app now reads both and writes with the new key. Do not roll back to an earlier deployment from here on: it only knows the old key.
2. With `DATABASE_URL` and both keys set in your shell, do a dry run. It prints the database host and counts the tokens on each key:

   ```bash
   node scripts/rotate-token-key.mjs
   ```

   If it reports tokens it cannot decrypt, stop and check that you pasted the right keys.
3. Re-encrypt, naming the host you just checked:

   ```bash
   node scripts/rotate-token-key.mjs --apply --expect-host=<host>
   ```

4. Repeat the dry run until no token uses the old key and none fails to decrypt. Then remove `TOKEN_ENCRYPTION_KEY_PREVIOUS` and redeploy. Keep the old key for as long as you keep backups made before the rotation.

## Limits

- Up to 200 spaces, 200 projects per space and 2,000 tasks per user. The workspace is loaded when the app opens, with at most 1,000 projects in total.
- Only the primary Google calendar is read and written.
- No email or push notifications, and no offline use.

## Contributing

Pull requests are welcome.

1. Branch from `develop` and open the pull request against `develop`. `main` is production and only receives releases.
2. Write tests for your change, and run `npm run typecheck`, `npm run lint`, `npm run db:check`, `npm test` and `npm run build`.
3. Use [Conventional Commits](https://www.conventionalcommits.org), for example `fix: keep the draft when a save fails`.

New features must also work in demo mode. This Next.js version has breaking changes compared with older ones, so check `node_modules/next/dist/docs/` before using its APIs.

## License

[MIT](LICENSE)
