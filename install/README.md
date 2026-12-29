# Database Installation Wizard (MIRREL 9)

This folder holds **all** of the database installation wizard code: router, EJS views, CSS, and
helpers. There is no installer controller/view outside this folder.

## How to use it

1. `npm run dev` from the `server` folder
2. Open `http://localhost:3000/install`
3. Step 1 (database connection) -> Step 2 (admin account) -> Step 3 (finish)

## Technical flow

| Step | Route | What it does |
| --- | --- | --- |
| 1 | `GET/POST /install/database` | Tests the MySQL connection, `CREATE DATABASE IF NOT EXISTS`, runs `system/database/schema.sql` |
| 2 | `GET/POST /install/admin` | Upserts the admin account (bcrypt), optionally an editor account + 3 pages + 4 demo posts |
| 3 | `GET /install/selesai` | Summary + writes `.env` and `install/installed.lock` |

## Files

- `index.js` - Express router, double-submit CSRF check, in-memory session, 3-step flow.
- `lib/database.js` - direct mysql2 connection (not the app pool), schema execution, demo seed.
- `lib/env-file.js` - reads/writes `.env` (other keys preserved), generates `JWT_SECRET`, lock file.
- `lib/validation.js` - form validation without extra dependencies.
- `lib/store.js` - in-memory wizard session storage (30 minute TTL).
- `lib/demo-content.js` - content for 3 demo pages + 4 demo posts (`pages` -> `post`).
- `views/` - `step-database`, `step-admin`, `step-finish`, `locked`, `disabled`, `error` + `partials/`.
- `public/install.css` - wizard styling, served as `/install/install.css`.

## Security

- Per-session CSRF token (hidden field `_csrf`, compared with `timingSafeEqual`).
- `Cache-Control: no-store` for every wizard page.
- Fully disabled when `NODE_ENV=production`.
- After a successful installation the wizard is locked by `installed.lock` (git-ignored).
- The database name is validated with `^[A-Za-z0-9_]{1,64}$` before being used as a SQL identifier.

## CLI alternative

`npm run db:setup` (file `system/database/setup.js`) runs the schema + demo seed data without a UI.
