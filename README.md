# CMS MIRREL 9

Starter website built with **Express 5 + EJS + MySQL**, with a REST API and server-side rendered
pages. All core code lives in the **`system/`** folder and follows the **router -> controller ->
model** flow, with `system/helper` for helper functions. The website EJS templates live in
**`themes/view/`** and the theme controllers (custom variables per view) live in
**`themes/controller/`**.

Short edit rule: do **not** change the `system/` folder unless you are actually working on core
logic; presentation changes belong in `themes/view/`, custom view variables/queries in
`themes/controller/`, styling in `public/assets/`, and configuration in `.env`.

The content architecture follows a simple WordPress-like pattern:

- `pages` = navigator/menu structure (name, url, theme, SEO metadata, `pagesId` hierarchy).
- `post` = content attached to a page through the relation **`pages.id = post.pagesId` (1 to many)**.
- The `articles` table has been **removed** and is no longer used.

Language: English is the primary language of this project. Code, comments, documentation, and UI
copy must be written in English; see `AI-AGENT/folder.md`.

## Folder structure

```
server/
├── server.js                 # Express bootstrap (EJS, helmet, cors, static, router, error handler, global apiUrl)
├── .env / .env.example       # Port, database, JWT, and session configuration
├── AI-AGENT/                 # Agent handbooks (agent-server.md, agent-cms.md, folder.md, vendor.md)
├── install/                  # Database installation wizard; may be deleted once installation is done
│   ├── index.js              # /install router: steps 1-3, CSRF, in-memory session
│   ├── lib/                  # database, env-file, validation, store, demo-content
│   ├── views/                # step-database, step-admin, step-finish, locked, disabled, error
│   └── public/install.css    # Wizard styling (standalone, not public/assets/style.css)
├── system/                   # CORE CODE (DO NOT EDIT)
│   ├── controller/
│   │   ├── api/              # health, auth, page, post, widget, cms, upload, file (JSON)
│   │   └── web/              # page (landing `/` + detail), post (list/detail), auth (login)
│   ├── database/
│   │   ├── schema.sql        # DDL for users_group, users, pages, post, label, widget & clipboard
│   │   └── setup.js          # Migration + demo seed data (npm run db:setup)
│   ├── helper/
│   │   ├── asyncHandler.js   # Async handler wrapper
│   │   ├── httpError.js      # Error carrying an HTTP status
│   │   ├── response.js       # Response format { success, message, data, meta }
│   │   ├── jwt.js            # Sign & verify JWT
│   │   ├── password.js       # Hash & compare password (bcryptjs)
│   │   ├── sanitize.js       # HTML/text sanitization (sanitize-html)
│   │   ├── slug.js           # slugify + unique slug
│   │   ├── pagination.js     # page/limit parsing + meta
│   │   ├── navigation.js     # Menu/breadcrumb + pageHref & postHref (public URLs)
│   │   ├── label.js          # Read `label` table rows (context.label)
│   │   ├── post.js           # Read one/many posts (context.post, context.post.all)
│   │   ├── widget.js         # Read widgets per category (context.widgets)
│   │   ├── theme.js          # pages.themes template resolution + theme controller loader
│   │   ├── format.js         # Date formatting & text truncation for views
│   │   ├── storage.js        # File manager path rules (UPLOAD_ROOT, folder/name checks, publicUrl, datetime)
│   │   └── file-signature.js # Allowed upload types + magic-byte detection (jpg/png/pdf/docx/xlsx)
│   ├── middleware/
│   │   ├── auth.middleware.js    # authenticate, authenticateSessionOrToken, optionalAuthenticate, authorize(role)
│   │   ├── session.middleware.js # loadSessionUser, requireSessionUser (website login)
│   │   ├── navigation.middleware.js # res.locals.navigation for every web view
│   │   ├── validate.middleware.js   # express-validator output -> 422 error
│   │   ├── upload.middleware.js     # Clipboard image upload (field `image`, max 5 MB) + file manager upload (field `files`, 1..10 x 10 MB)
│   │   └── error.middleware.js      # 404 handler & centralized error handler
│   ├── model/
│   │   ├── db.js             # mysql2 connection pool
│   │   ├── user.model.js     # `users` table queries
│   │   ├── page.model.js     # `pages` table queries (navigator + public slug/url)
│   │   ├── post.model.js     # `post` table queries (content inside a page + pageSlug)
│   │   ├── label.model.js    # `label` table queries (UI text/labels)
│   │   ├── widget.model.js   # `widget` table queries (global/page widgets + pageSlug)
│   │   ├── cms.model.js      # CMS table registry (post/widget/label) for the HTML editor
│   │   └── clipboard.model.js # `clipboard` table queries (editor clipboard upload log)
│   ├── router/
│   │   ├── index.js          # Mounts /api/v1 and the web pages
│   │   ├── api/              # index, health, auth, page, post, widget, cms, upload, file routers
│   │   └── web/              # index + auth.router.js (/login redirect to the CMS, /logout)
│   ├── validation/
│   │   ├── page.validation.js  # express-validator rules for /pages
│   │   ├── post.validation.js  # express-validator rules for /posts
│   │   ├── widget.validation.js # express-validator rules for /widgets
│   │   ├── cms.validation.js   # express-validator rules for /cms (HTML editor)
│   │   ├── upload.validation.js # express-validator rules for clipboard upload (tableName/tableField/tableId)
│   │   └── file.validation.js   # express-validator rules for /files (folder paths, names, delete list)
│   ├── public/               # Internal system assets (login-only at /system; tags printed by cms-footer.ejs)
│   │   ├── js/cms-editor.js # CMS <iframe> preview bridge + admin CMS editor init + drag & drop grid + Add/Delete Widget
│   │   ├── styles/quill-editor-custom.css # Editor widget CSS
│   │   ├── styles/drag-and-drop.css   # Widget grid drag & drop CSS (.row.grid/.grid-item + .mirrel9-drag-handle/.mirrel9-delete-handle/.mirrel9-edit-button pills)
│   │   └── README.md         # Explanation of the internal system assets
│   └── view/
│       └── admin/partials/  # Internal partials (do not edit)
│           ├── quill-editor.ejs  # Quill widget with the full toolbar (post.content, rendered by asLogin)
│           ├── contenteditable.ejs # Inline contenteditable widget (title + h1..h6, rendered by asLogin)
│           ├── cms-footer.ejs  # Login-only: cms-editor.js + drag-and-drop.css + /env.js + Quill/Packery/Draggabilly CDN (server.js -> res.locals.cmsFooter)
│           └── README.md         # Explanation of this internal partials folder
├── themes/
│   ├── controller/           # Theme controllers (editable): custom variables per view
│   │   ├── home.controller.js    # For themes/view/home.ejs
│   │   ├── pages.controller.js   # For themes/view/pages.ejs
│   │   └── posts.controller.js   # For themes/view/posts.ejs
│   └── view/                 # Website EJS templates (editable)
│       ├── home.ejs          # Landing page fallback + sample theme (pages.themes = home)
│       ├── pages.ejs         # Global page template (landing page + /<slug>)
│       ├── posts.ejs         # Global post template: list (/post) + detail (/post/:slug, /<pageSlug>/<postSlug>)
│       ├── partials/         # head, navbar, footer (intentionally only 3)
│       └── error/404.ejs,500.ejs # Error pages
└── public/
    ├── assets/
    │   └── style.css            # Styling for the whole site
    ├── upload/               # Uploaded files: file manager root (/api/v1/files, served at /upload/...; example: photo.jpg)
    │   └── clipboard/        # Images pasted into the Quill editor (runtime, git-ignored; keep README.md)
    └── admin.spa/index.html  # 0-byte placeholder (served by the static middleware)
```

The Quill CDN tags (Snow CSS + core JS + SRI), the widget CSS link
`/system/styles/quill-editor-custom.css`, `/system/js/cms-editor.js?v=<n>` (`defer`), the
`/system/styles/drag-and-drop.css` link, and the `/env.js` script all live in
`system/view/admin/partials/cms-footer.ejs` (login-only). `server.js` renders that partial once at
startup and sends it through `res.locals.cmsFooter` (markup when `login = true`, `''` for guests),
so any view simply prints `<%- cmsFooter %>` at the end of `<body>` (`themes/view/posts.ejs`,
`themes/view/pages.ejs`, `themes/view/home.ejs`). Guests load no editor asset at all:
`themes/view/partials/head.ejs` now loads only Bootstrap CSS + `/assets/style.css` (it no longer
loads `cms-editor.js`, `drag-and-drop.css`, or `/env.js`). Rule: `/system/js/cms-editor.js` MUST
stay inside the system folder (`system/public/js/`, served at `/system/js/...`) and is only
loaded/accessed while logged in; never move it to `public/` or into `head.ejs`. The other widget
JS/CSS files live in `system/public/` and are served by `server.js` at `/system/...` only while a
login session is active (guests get 404), except for the two files in `PUBLIC_SYSTEM_ASSETS`
(`/styles/drag-and-drop.css` and `/js/cms-editor.js`; both URLs are still directly fetchable by
guests, but their `<link>`/`<script>` tags are login-only through `cms-footer.ejs`); see
`system/public/README.md`. Every partial in `system/view/admin/partials/` is an internal system file
(users must not edit or move them); see `system/view/admin/partials/README.md` for the explanation.

## Setup

```bash
cd server
npm install

# 1. Adjust the database credentials in .env (default: root with no password)
# 2. Create the database + tables + demo data
npm run db:setup

# 3. Run the server
npm run dev      # nodemon
npm start        # production
```

Open `http://localhost:3000`.

`npm run db:setup` runs `system/database/schema.sql` and then creates demo data **without deleting**
existing data: 2 users (admin/editor), 3 pages (`beranda`, `berita`, `tentang-kami`), and 4 posts
attached to those pages. The `articles` table is no longer created; the `widget` table is created
but left empty (no seed data). The database name follows `DB_NAME` in `.env` (default
`cms_mirrel9`).

The script also aligns an older database: the `pages.slug`, `pages.href`, and
`pages.hrefTargetBlank` columns plus the `pages.slug` unique index are added automatically when
missing, so a database dumped from an earlier MIRREL version only needs one `npm run db:setup` run.

## Database installation wizard (`/install`)

Besides the `npm run db:setup` CLI, the database can be prepared from the browser:

1. Run the server: `npm run dev`
2. Open `http://localhost:3000/install`
3. **Step 1 - Database connection:** fill in host, port, user, password, and database name.
   The **Test Connection** button only tests the connection; the **Create Database & Continue**
   button creates the database (when missing) and then runs `system/database/schema.sql`.
4. **Step 2 - Administrator account:** fill in the admin name, email, and password. Tick the sample
   data option to add 1 editor account + 3 pages + 4 demo posts.
5. **Step 3 - Finish:** installation summary. The wizard writes `.env` (including a new
   `JWT_SECRET` and `SESSION_SECRET`) and the `install/installed.lock` marker.

Wizard notes:

- All wizard code lives in `server/install/` (router, EJS views, CSS, and helpers). There is no
  extra controller or view in `system/controller/` or `themes/view/`; `server.js` only mounts it
  with `app.use('/install', require('./install'))`.
- When `install/installed.lock` already exists, `/install` shows the locked page. Delete that file
  or open `/install?force=1` to reinstall (the schema is re-run, existing data is kept).
- The wizard is automatically disabled when `NODE_ENV=production`. Delete the `install/` folder
  after a production deploy.
- Restart the server after installation so the new `.env` values are used.

Environment variables used:

| Variable | Default | Description |
| --- | --- | --- |
| `PORT` | `3000` | HTTP server port |
| `DB_HOST` / `DB_PORT` | `127.0.0.1` / `3306` | MySQL/MariaDB location |
| `DB_USER` / `DB_PASSWORD` | `root` / (empty) | Database credentials |
| `DB_NAME` | `cms_mirrel9` | Database name |
| `JWT_SECRET` | - | **Must be changed** before production (API) |
| `JWT_EXPIRES_IN` | `7d` | JWT token lifetime |
| `SESSION_SECRET` | - | **Must be changed** before production (website login session) |
| `SESSION_COOKIE_NAME` | `mirrel9.sid` | Name of the website session cookie |
| `SESSION_EXPIRES_HOURS` | `168` | Website login session lifetime in **hours** (168 hours = 7 days = `JWT_EXPIRES_IN=7d`; keep it aligned with `JWT_EXPIRES_IN`) |
| `SESSION_COOKIE_SAMESITE` | `lax` | `SameSite` of the login session cookie: `lax` \| `strict` \| `none`; `none` = `SameSite=None; Secure` over HTTPS so login works inside a cross-site `<iframe>` (plain HTTP automatically falls back to `lax`) |
| `TRUST_PROXY` | - | Optional `app.set('trust proxy', ...)` value (e.g. `1` for one hop) behind an HTTPS reverse proxy; without it `req.secure` is false and the `SameSite=None; Secure` cookie is not sent |
| `FRAME_ANCESTORS` | `*` | Origins allowed to frame the website (CSP `frame-ancestors`): `*`/empty = every origin with no CSP header, `none` = not allowed, or a space-separated origin list |
| `CMS_URL` | `http://localhost:4200` | Angular CMS origin (no trailing slash): redirect target of `GET /login`, `POST /logout`, and `requireSessionUser`, and the origin allowed to call the REST API with credentials. Set it to the CMS origin in production |
| `CORS_ORIGINS` | origin `CMS_URL` + `http://127.0.0.1:4200` | Comma-separated list of origins allowed to call the REST API with credentials (`Access-Control-Allow-Credentials: true`) so the website session cookie is stored; other origins still get `*` without credentials |

Demo accounts created by `npm run db:setup`:

| Role | Email | Password |
| --- | --- | --- |
| admin | `admin@mirrel9.local` | `Admin#12345` |
| editor | `editor@mirrel9.local` | `Editor#12345` |

## Website pages (EJS)

| URL | View | Description |
| --- | --- | --- |
| `GET /` | `themes/view/<pages.themes>.ejs`, default `themes/view/pages.ejs` | The page with `pages.landingPage = 1` plus its posts through `system/controller/web/web.controller.js` (`landing` -> `renderPage`); falls back to `themes/view/home.ejs` when there is no landing page yet; `?data=json` returns the locals as JSON |
| `GET /:pageSlug` | `themes/view/<pages.themes>.ejs`, default `themes/view/pages.ejs` | Navigator page from `pages.slug` (`/berita`, `/tentang-kami`) plus the page's posts; `?data=json` returns the locals as JSON |
| `GET /:pageSlug/:postSlug` | `themes/view/posts.ejs` | Post detail inside a page, e.g. `/berita/panduan-cepat-rest-api-dengan-jwt`; the post must belong to that page |
| `GET /post` | `themes/view/posts.ejs` | List of all posts, search (`?search=`), pagination (`?page=`) |
| `GET /post/:slug` | `themes/view/posts.ejs` | Post detail through the generic URL (still supported) |
| `GET /p/:url` | - | `301` redirect to `/<slug>` (compatibility with the legacy `pages.url` column) |
| `GET /artikel`, `/artikel/:slug` | - | `301` redirect to `/post` (legacy url compatibility) |
| `GET /login` | - | `302` redirect to `<CMS_URL>/login` (website login lives only in the Angular CMS; there is no EJS login form) |
| `POST /logout` | - | Destroys the session + the `mirrel9.sid` cookie, then redirects `302` to `<CMS_URL>/logout` (the CMS logout screen also removes the JWT in the browser) |

The website menu is built from the `pages` table (`status = 1`, `presence = 1`) by
`system/middleware/navigation.middleware.js`; the `landingPage = 1` page is skipped because the
brand already points to `/`. The middleware stores the flat rows in `res.locals.navigationRows` and
the tree in `res.locals.navigation`, then `web.controller.renderPage` sends `navigation` (the tree)
together with `page`, `posts`, `breadcrumb`, `children`, and `pagination` in **one locals object** -
the view only reads those locals and never queries/fetches data from anywhere else. Because the
middleware already fetched the rows, the `pages` view does not run a second `pages` query. When the
database is not ready yet, the welcome page still renders and shows the `npm run db:setup` guide.

The page template follows the `pages.themes` column: `home` uses `themes/view/home.ejs`, any other
value uses `themes/view/<themes>.ejs`, while an empty value, `default`, or a theme whose file is
missing uses `themes/view/pages.ejs` as the default page template. The landing page `/` follows the
same rule because it is rendered through `system/controller/web/web.controller.js` (`renderPage`).
Template resolution lives in `system/helper/theme.js`; theme names are limited to letters/digits/
`-`/`_` so they cannot point at a file outside the `themes/view/` folder.

### Theme controller (custom variables per view)

Every view has its own theme controller in `themes/controller/` that users may edit:

| View | Theme controller | Built-in variables from the system |
| --- | --- | --- |
| `themes/view/home.ejs` | `themes/controller/home.controller.js` | `title`, `databaseError`, `navigation`, `posts` (on the landing page `page`, `theme`, `breadcrumb`, `children`, `pagination` are also available) |
| `themes/view/pages.ejs` | `themes/controller/pages.controller.js` | `title`, `page`, `theme`, `databaseError`, `navigation`, `posts`, `breadcrumb`, `children`, `pagination` |
| `themes/view/posts.ejs` | `themes/controller/posts.controller.js` | `title`, `post`, `posts`, `page`, `related`, `search`, `category`, `pagination`, `navigation`, `login` |

How it works: the system prepares the built-in locals -> calls
`themes/controller/<view>.controller.js` matching the view name -> merges the object returned by
the controller into the locals -> renders EJS (or `res.json` for `?data=json` on `/` and
`/<slug>`). When the controller file does not exist, the system still runs with the built-in
locals.

Controller file shape:

```js
module.exports = async function pagesController(locals, context) {
  const { title, page, posts } = locals;
  const rows = await context.db.query(
    'SELECT COUNT(*) AS total FROM `post` WHERE `pagesId` = ? AND `status` = 1',
    [page ? page.id : 0],
  );

  return { title, page, posts, totalPagePosts: Number(rows[0] ? rows[0].total : 0) };
};
```

- `locals` holds the built-in system variables the view already uses.
- `context` provides `req`, `res`, `params`, `query`, `db` (`db.query(sql, params)`), `label`,
  `post`, `widgets`, `models` (`label`, `page`, `post`, `user`, `widget`), and `helpers` (`format`,
  `sanitize`, `slug`, `pagination`, `navigation`, `label`, `post`, `widgets`).
- A label from the `label` table (column `name` -> `content`) is as simple as
  `const siteName = await context.label('site_name', 'MIRREL 9');`. When the `site_name` row does
  not exist yet, the helper auto-inserts `name = 'site_name'` with `content = 'MIRREL 9'`; when the
  second argument is empty/omitted (`context.label('site_name')`), `content` is filled with
  `'site_name'`. An existing row whose `content` is empty is filled with that default value
  (existing content is never overwritten). While the database is not ready, the default value is
  returned without an insert. For the full record use `context.label.row('site_name')`
  (`{ id, name, content, href }`) or `context.label.all()` (`{ name: content }`).
- A post is read with `const post = await context.post('sample_post');` -> one post object. The key
  is treated as a URL slug: the exact slug is looked up first, then `slugify(key)` (e.g.
  `sample_post` -> `sample-post`). When missing, the helper auto-inserts a default post (that URL
  `slug`, `title` = key, `h1` = title, `status` = 1, `pagesId` = 0) and returns the row. A number
  means `post.id`; the options `{ by: 'slug' | 'category' | 'id', status, pagesId }` are available
  (`id`/`category` modes are read-only). By default only active posts (`status = 1`) are returned;
  pass `{ status: null }` for every status. When the database is not ready -> `null`. For many
  posts use `const list = await context.post.all({ limit: 6 })` (array, `[]` when the database has
  a problem).
- Widgets are read with `const widgets = await context.widgets('categories');` -> array of active
  widgets (`status = 1`) in the `category` column (`WHERE category = ?`), ordered by `sorting` then
  `id`. When a non-empty category has no widget yet, the helper auto-inserts one default widget
  (`title` = category, `h1` = title, `status` = 1, `sorting` = 999) and returns the array containing
  that row. An empty category means all active widgets; the `{ status, pagesId }` options are
  available (rows with `pagesId IS NULL` are included as global widgets). When the database is not
  ready -> `[]`.
- The returned object is merged into the locals (it may override built-in values such as `title`).
- New page theme (`pages.themes = promo`): create `themes/view/promo.ejs` and optionally
  `themes/controller/promo.controller.js` with the same pattern.
- EJS views still must not query the database; put queries in the theme controller. Theme
  controllers run on the server (trust them like any other backend code); outside
  `NODE_ENV=production` the controller file is reloaded per request so changes take effect
  immediately.

To inspect the raw data, append `?data=json` to any page (e.g. `/?data=json`,
`/berita?data=json&page=1`, `/berita/tips-menulis-konten-yang-mudah-dibaca?data=json`,
`/post?data=json`): the response contains the page locals as JSON without rendering EJS - navigator
pages (`/`, `/<slug>`) send `title`, `page`, `theme`, `databaseError`, `navigation`, `posts`,
`breadcrumb`, `children`, `pagination`; post pages (`/<pageSlug>/<postSlug>`, `/post`,
`/post/:slug`) send `title`, `navigation`, `post`, `posts`, `page`, `related`, `search`, `category`,
`pagination`. 404/500 errors are also answered as JSON when `?data=json` is sent (see
`system/helper/request.js`).

Slugs used by the router and therefore unavailable to pages: `post`, `artikel`, `p`, `login`,
`logout`, `install`, `api`, and `assets`. `pages.slug` matching follows the `utf8mb4_general_ci`
collation (case-insensitive), so `/tentang-kami` still finds the slug `tentang-Kami`.

## Website login (session)

Website pages use a **session**, not JWT (JWT is still used by `/api/v1`). Website login lives in
**one place only: the Angular CMS** (`mirrel9-cms-ng21`); there is no EJS login form anymore.

```
GET    /login                  -> system/controller/web/auth.controller.js redirectToLogin
                                  -> 302 <CMS_URL>/login
POST   /logout                 -> destroySession (req.session.destroy + clearCookie)
                                  -> 302 <CMS_URL>/logout
POST   /api/v1/auth/session    -> authenticate (Bearer JWT) -> storeSessionUser()
                                  -> req.session.regenerate()
                                  -> req.session.user = { id, name, email, role, loginAt }
DELETE /api/v1/auth/session    -> destroySession() (called by the CMS logout screen, token optional)
requireSessionUser             -> guests are redirected to <CMS_URL>/login
```

The flow: the user logs in on the Angular CMS login screen (`<CMS_URL>/login`) ->
`POST /api/v1/auth/login` (JWT) -> the CMS calls `POST /api/v1/auth/session` with the Bearer token
and `withCredentials: true` -> the server stores `req.session.user` + sends the `mirrel9.sid`
cookie -> EJS pages know the user is logged in. The CMS origin must be registered in `CMS_URL` /
`CORS_ORIGINS` so the browser is willing to store that cookie. Every session call from the CMS is
*best-effort*: the CMS login/logout keeps working even when the call fails (the CMS interceptor
excludes `/auth/session` from the 401 redirect). The CMS URL comes from `system/helper/cms.js`
(`getCmsUrl()`, `getCmsLoginUrl()`, `getCmsLogoutUrl()`); `res.locals.cmsUrl` is still available as
an EJS global, but the website navbar no longer shows Sign in / Sign out links or a link to
`<%= cmsUrl %>/home`.

The session is configured in `server.js` (`express-session`, cookie `mirrel9.sid`, `httpOnly`,
`sameSite` from `SESSION_COOKIE_SAMESITE` in `.env` (`lax` default / `strict` / `none`), lifetime
`getSessionMaxAgeMs()` from `.env` `SESSION_EXPIRES_HOURS` in hours, default 168 hours = 7 days so
it matches `JWT_EXPIRES_IN=7d`). The cookie options are computed per request by
`getSessionCookieOptions(req)` in `system/middleware/session.middleware.js`:
- `lax`/`strict`: `secure` is only enabled when `NODE_ENV=production`.
- `none`: the cookie becomes `SameSite=None; Secure` on HTTPS requests (`req.secure`), so login also
  works inside a cross-site `<iframe>`. On plain HTTP `express-session` refuses to send a `Secure`
  cookie (no `Set-Cookie`), so the option automatically falls back to `SameSite=Lax` without
  `Secure` to keep normal page login working; cross-site iframe login only works over HTTPS. When
  TLS is terminated by a reverse proxy, set `TRUST_PROXY` in `.env` (e.g. `1`) so `req.secure`
  evaluates to `true`.
`POST /logout` uses the same cookie options (without `maxAge`) for `clearCookie`.
`system/middleware/session.middleware.js` copies `req.session.user` into `res.locals.sessionUser` so
EJS views can read the user data without changing controllers. `partials/navbar.ejs` intentionally
shows no Sign in / Sign out controls because login/logout live entirely in the Angular CMS.
`server.js` also fills `res.locals.login` (boolean: `true` when `req.session.user` exists, `false`
for guests), so every EJS view can use `login` as the global login state (`posts.ejs` /
`pages.ejs` use it for the Quill editor). The same middleware fills `res.locals.cmsFooter`: the
`system/view/admin/partials/cms-footer.ejs` markup while a login is active, `''` for guests, so any
EJS view can print `<%- cmsFooter %>` without an `if (login)`.

The global REST API base URL is defined in `server.js`: `const apiUrl = '/api/v1'`, the same prefix
mounted in `system/router/index.js` (`router.use('/api/v1', apiRouter)`). The value is available as
`global.apiUrl` (usable without an import in `server.js`, `system/**`, and `themes/controller/**`),
is sent to every EJS view through `res.locals.apiUrl` (views just write `<%= apiUrl %>`, e.g.
`<%= apiUrl %>/health`), and is served to the browser as `http://localhost:3000/env.js` (route
`GET /env.js` in `server.js`, body `const apiUrl = '/api/v1';` + `window.apiUrl = apiUrl;`,
`Cache-Control: no-store`), loaded by `system/view/admin/partials/cms-footer.ejs` (login-only,
through the global `cmsFooter`) with `<script src="/env.js"></script>`. Browser scripts can use
`apiUrl` or `window.apiUrl`, e.g. `fetch(`${window.apiUrl}/health`)`. Change `const apiUrl` in
`server.js` when the REST API lives on another origin, e.g. `http://localhost:3000/api/v1`; the
content of `/env.js` follows automatically.

The post detail page (`themes/view/posts.ejs`) loads **Quill 2.0.3** straight from the jsDelivr CDN:
Snow CSS + core JS (pinned version + SRI `integrity`), the widget CSS link
`/system/styles/quill-editor-custom.css` (styles for the `.editor-widget`, `.editor-shell`,
`.editor-actions`, `.editor-status`, `.editor-output` classes of `quill-editor.ejs` and the
`.post-inline-widget`, `.post-inline-editor`, `.post-inline-status` classes of
`contenteditable.ejs`), and the drag & drop CSS link `/system/styles/drag-and-drop.css` (for the
widget grid `.row.grid` + `.col-* .grid-item` + `.mirrel9-drag-handle` in `themes/view/pages.ejs`)
all live in `system/view/admin/partials/cms-footer.ejs`, which reaches the view through the global
variable `cmsFooter` (markup only when `login`, `''` for guests) and is printed at the end of
`posts.ejs`. The `/system/js/cms-editor.js?v=<n>` script (`defer`) is printed by `cms-footer.ejs` as
well (login-only; the CMS `<iframe>` preview bridge is active for a login session), and so is
`/env.js`. That widget CSS uses the `:root` variables from `public/assets/style.css` (with
fallbacks), so editor styling is the same on every theme without copying the rules into
`style.css`.

Which post fields become editors is decided by the global function `asLogin(dataReturn)`
(`system/helper/editor.js`, registered as `global.asLogin` in `server.js` and also available as
`context.asLogin`). Other global functions from the same file: `asLoginWidgets`
(`global.asLoginWidgets`), `widgetActionHtml` (`global.widgetActionHtml`, login-only widget card
markup: drag handle + Delete badge + Edit button), `widgetActionRows` (`global.widgetActionRows`,
stamps the `action` property onto the widget array; already automatic through `context.widgets(...)`
/ `context.getWidget(...)`), and `widgetAddActionHtml` (`global.widgetAddActionHtml`, login-only
**Add Widget** bar markup: `[data-mirrel-action="add-widget"]` button +
`[data-mirrel-widget-status]`, `''` for guests; example
`const pagesWidgetsAction = widgetAddActionHtml('pagesWidgets', login);`, or through
`context.widgetAddActionHtml('pagesWidgets')` which already reads `res.locals.login`). A theme
controller only builds a `dataReturn` containing the original `post` and calls
`return asLogin(dataReturn);` (no variant option):
- `login = true` -> `asLogin` returns a copy of `dataReturn` with every editor field replaced by the
  internal widget markup: `post.content` uses the full-toolbar Quill widget (`id` **unique +
  random** `quill-editor-<postId>-<field>-<random>`, internal partial
  `system/view/admin/partials/quill-editor.ejs`, the initial column value escaped by EJS), while
  `post.title` and `post.h1`..`post.h6` use the inline `contenteditable` widget (unique + random
  `id` `contenteditable-<postId>-<field>-<random>`, internal partial
  `system/view/admin/partials/contenteditable.ejs`, wrapper
  `[data-mirrel-contenteditable-widget]`, `[data-inline-status]`,
  `mirrel-data-json="{id, table, field}"`, no Quill simple toolbar). The view only prints
  `<%- post[field] %>`. Because the `post` locals are what changes, the result is the same on the
  HTML page **and** on `?data=json`. The original `post` object is not mutated.
- `login = false` -> `asLogin` returns `dataReturn` untouched; the `post` fields keep their original
  values and the page only shows the content without widgets/Quill assets. The `title` and
  `h1`..`h6` fields contain sanitized HTML (`cleanHtml`) so the view renders them with `<%- %>`; for
  guests there is no `contenteditable`/`mirrel-data-json` attribute.
- Partial render failure -> `asLogin` returns the original `dataReturn` + logs a warning (it never
  throws).

The partial is safe to include repeatedly for several posts/editors on one page. Every Quill editor
uses `TOOLBAR_FULL` in `system/public/js/cms-editor.js`; the placeholder is read from
`data-quill-placeholder` (`Write content...`). This script initializes every `[data-mirrel-editor]`
holder and every inline `[data-mirrel-contenteditable]` field (plus the fallback
`[contenteditable="true"][mirrel-data-json]`). For Quill, the buttons
(`data-quill-action="save|reset"`) and the status (`data-quill-status`) are matched per
`[data-mirrel-editor-widget]` wrapper; the old ids `#quill-save`/`#quill-reset`/`#quill-status` are
still supported for single-editor views. Each editor carries `mirrel-data-json="{id, table, field}"`,
so the Save button or the `Ctrl+S` / `Cmd+S` shortcut for the active field (Quill or inline) saves
that field's column through the global CMS REST API `PUT/GET /api/v1/cms/posts/:id` (body
`{ field, content }`; requires an admin/editor login through `/login` or a Bearer token); the editor
HTML (`getSemanticHTML()`) uses the same format as the `post.content` column. CSP is disabled in
`server.js`, so external CDNs need no allowlist.

Images pasted into the Quill editor (screenshots, "Copy image", or HTML containing
`<img src="data:image/...">`/`blob:`) are uploaded automatically by `cms-editor.js` to
`POST /api/v1/uploads/clipboard` using the `/login` session (or an admin/editor Bearer token). The
editor sends `tableName=post`, `tableField=content`, and `tableId=<post.id>` from the
`mirrel-data-json` metadata; the server stores the file under a UUID name in
`public/upload/clipboard/`, records one row in the `clipboard` table (`tableName='post'`,
`tableField='content'`, `tableId=post.id`, `fileName='<uuid>.<ext>'` i.e. the stored clipboard image
name, `presence=1`, `inputBy`/`updateBy`=uploader user), then the relative URL
`/upload/clipboard/<uuid>.<ext>` is inserted as a Quill image; `cleanHtml()` keeps that relative URL
when the post is saved (unlike `data:`, which is stripped). The full contract lives in
`public/upload/clipboard/README.md`.

| Important note | Description |
| --- | --- |
| `SESSION_SECRET` | Must be changed in production; otherwise the default value in `server.js` is used. |
| Session storage | Still **MemoryStore** (the express-session default): lost on server restart and unsuitable for multiple processes. Use a store such as `express-mysql-session`/Redis in production. |
| Session contents | Password hashes never enter the session; only `id`, `name`, `email`, `role`, `loginAt`. |
| CMS redirect | `GET /login`, `POST /logout`, and `requireSessionUser` only redirect to the `CMS_URL` origin (never to a user-supplied parameter), so there is no open redirect. |
| CORS credentials | Only origins in `CMS_URL` / `CORS_ORIGINS` receive `Access-Control-Allow-Origin` + `Access-Control-Allow-Credentials: true`; other origins still get `*` without credentials. |
| Session bridge | `POST /api/v1/auth/session` requires a valid Bearer token (`authenticate`) and regenerates the session id; `DELETE /api/v1/auth/session` only destroys the session belonging to the sending cookie. |
| Logout | Uses `POST` so it cannot be triggered by a link/GET (reduces the logout CSRF risk). |
| Page protection | Add `requireSessionUser` to web routes that need a login. |

## REST API v1

Base URL: `/api/v1`

| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| GET | `/health` | Public | Application & database status |
| POST | `/auth/register` | Public | User registration (role `user`) |
| POST | `/auth/login` | Public | Login, returns a JWT |
| GET | `/auth/me` | Bearer token | Logged-in user profile |
| POST | `/auth/logout` | Bearer token | Logout info (the token is dropped on the client) |
| POST | `/auth/session` | Bearer token | Website session bridge: stores `req.session.user` + sends the `mirrel9.sid` cookie from the CMS JWT (called by the CMS with `withCredentials: true`); response `{ user, sessionId }` |
| DELETE | `/auth/session` | Session cookie | Destroys the website session + `mirrel9.sid` cookie (called by the CMS logout screen; token optional) |
| GET | `/pages` | Public / token | Page list; `page`, `limit`, `search`, `status`, `presence`, `landingPage`, `pagesId` |
| GET | `/pages/:id` | Public / token | Page detail |
| GET | `/pages/:id/posts` | Public / token | Posts of one page (`pages.id = post.pagesId`) |
| POST | `/pages` | admin / editor | Create a page |
| PUT | `/pages/:id` | admin / editor | Update a page (partial) |
| DELETE | `/pages/:id` | admin / editor | Delete a page (soft delete: `presence = 0`, `slug` becomes `delete-<id>-<YYYYMMDDHHmmss>`) |
| GET | `/posts` | Public / token | Post list; `page`, `limit`, `search`, `status`, `pagesId`, `usersGroupId`, `category` |
| GET | `/posts/:id` | Public / token | Post detail |
| POST | `/posts` | admin / editor | Create a post |
| PUT | `/posts/:id` | admin / editor | Update a post (partial) |
| DELETE | `/posts/:id` | admin / editor | Delete a post |
| POST | `/widgets` | admin / editor | Create a widget; body `{ category, pagesId?, title?, h1?..h6?, img?, href?, content?, publishedDate?, sorting?, status? }` (defaults: `title` = `category`, `h1` = `title`, `sorting` 999, `status` 1, empty `pagesId` = global widget) |
| PUT | `/widgets/sorting` | admin / editor | Save the widget order produced by drag & drop; body `{ category, items: [{ id, sorting }] }`; updates `widget.sorting` (plus `updateBy`/`updateDate`) only for `WHERE category = ? AND id IN (...)` |
| DELETE | `/widgets/:id` | admin / editor | Delete a widget (hard delete); used by the Delete button (`.mirrel9-delete-handle`) in the `themes/view/pages.ejs` widget grid, which is only rendered while logged in; `404` when the widget does not exist |
| GET | `/cms` | admin / editor | CMS tables supported by the editor (`post/posts`, `widget/widgets`, `label/labels`) with their editable columns (`fields`) |
| GET | `/cms/:table/:id` | admin / editor | Read one CMS record for the HTML editor |
| PUT | `/cms/:table/:id` | admin / editor | Update one editor column (HTML cleaned by `cleanHtml()`); body `{ "content": "...", "field"?: "content"\|"title"\|"h1".."h6" }` (`field` defaults to `content`) |
| POST | `/uploads/clipboard` | admin / editor | Clipboard image upload for the Quill editor (`multipart/form-data`: `image` file max 5 MB, PNG/JPEG/GIF/WebP verified from magic bytes, plus `tableName=post`, `tableField=content`, `tableId=<post.id>`); stores the file in `public/upload/clipboard/`, adds a `clipboard` row (`fileName` = `<uuid>.<ext>`), `201` response with `{ id, url: '/upload/clipboard/<uuid>.<ext>', filename, mime, size }` |
| GET | `/files/folders` | admin / editor | Every folder under `public/upload` (recursive, root excluded): `[{ name, path }]` sorted by path — sidebar of the CMS file manager |
| GET | `/files` | admin / editor | Files of one folder; query `folder` (optional, relative to `public/upload`, empty = root); `[{ name, path, folder, extension, mime, size, modified, url }]` + `meta: { folder, total }` |
| POST | `/files` | admin / editor | Upload 1..10 files (`multipart/form-data`: repeated `files` part, max 10 MB each, jpg/jpeg/png/pdf/docx/xlsx verified by magic bytes, plus optional text part `folder`); collisions become `name-2.ext`; `201` with the stored entries |
| POST | `/files/folders` | admin / editor | Create a folder; body `{ folder?, name }`; `201` `{ name, path }`, `409` when it exists |
| PUT | `/files` | admin / editor | Rename one file; body `{ folder?, name, newName }` (extension must stay in the allowlist); `409` when the target exists |
| DELETE | `/files` | admin / editor | Delete 1..50 files; body `{ folder?, names[] }`; `200` `{ deleted, missing }`; deleting from `clipboard` also removes the matching `clipboard` rows |

Note: the `/articles` endpoints have been **removed**; all content is managed through `/posts`.

Page notes (`pages`): visitors only see pages with `status=1` and `presence=1`. Users with a token
see everything and may use `?status=0|1|all`, `?presence=0|1|all`, `?landingPage=0|1|all`,
`?pagesId=<parent id>`. The `slug` column (unique) is the public URL of the page: it is generated
from `name` (`Tentang Kami` -> `tentang-kami`, duplicates become `tentang-kami-2`) and must be a
single segment because it is used as `/<slug>`. The `url` column is kept for compatibility with the
legacy `/p/<url>` URL and may contain segments (`produk/unggulan`). A page with `ilock=1` cannot be
updated/deleted (HTTP `423`) unless you send `{"ilock": 0}` to unlock it. `DELETE` returns `409`
while the page still has sub-pages **or** still has posts (`post.pagesId`), so move/delete the posts
first. `DELETE` is only a **soft delete**: the row is not removed from the database, `presence` is
set to `0` (the page disappears from the public site, navigation, public lists, and `GET /pages/:id`
for guests) and `slug` is replaced with `delete-<id>-<YYYYMMDDHHmmss>` (server local time) so the
original slug can be reused by a new page. Because `GET /pages` with a token still returns rows with
`presence=0` by default, the Angular CMS list always sends `?presence=1`.

Post notes (`post`): visitors only see posts with `status=1`. Users with a token see everything and
may use `?status=0|1|all`, `?pagesId=<page id>`, `?usersGroupId=<group id>`, `?category=<category>`,
and `?search=` (searches `title` and `slug`). The `slug` column is generated from `title`
(`Judul Post` -> `judul-post`, duplicates become `judul-post-2`) and must be unique. List order:
`sorting` ASC then the newest `publishedDate`. The `h1`-`h6`, `img`, and `content` columns are
stored as text/HTML (HTML cleaned with `sanitize-html`), while `publishedDate` accepts ISO 8601
(`2026-01-31T10:00:00Z`) or the MySQL format (`2026-01-31 10:00:00`). A `pagesId` that does not
exist is rejected with `422`; `pagesId = 0` means the post is not attached to any page yet.

The `/pages/:id/posts` endpoint forces the `pagesId` filter from the parameter so its content is
always the posts of that page. Visitors also receive `404` when the page is inactive/hidden.

Widget notes (`/widgets`): `POST /api/v1/widgets` is used by the **Add Widget** button in
`themes/view/pages.ejs` (through `cms-editor.js`, body `{ "category": "pagesWidgets" }`, then
reload). Only `category` is required; `title` defaults to `category`, `h1` defaults to `title`,
`h2`..`h6`, `img`, `href`, `content` default to empty, `sorting` defaults to 999, `status` defaults
to 1, and `publishedDate` defaults to the current time (accepts ISO 8601 or the MySQL format). An
empty/0 `pagesId` means a global widget (`NULL` in the database, like the default `pagesWidgets`
card); a `pagesId` that does not exist is rejected `422`. The `content` column is cleaned by
`cleanHtml()`, text columns by `cleanText()`. `inputBy`/`updateBy` are filled with the logged-in
user. Access `admin`/`editor` through the `/login` session cookie or a Bearer token: no login `401`,
other roles `403`, invalid data `422`.

`PUT /api/v1/widgets/sorting` is used by the `themes/view/pages.ejs` drag & drop grid: after
`dragItemPositioned`, `cms-editor.js` sends `{ category, items: [{ id, sorting }] }` (the category
comes from the grid `data-mirrel-widget-category` attribute, default `pagesWidgets`), then the model
runs `UPDATE widget SET sorting = CASE id ... WHERE category = ? AND id IN (...)` so only rows of
that category change. `category` is required, `items` needs at least 1 entry, every `id` >= 1 and
`sorting` 0-32767; duplicate `id` values are rejected `422`.

`DELETE /api/v1/widgets/:id` is used by the **Delete** badge (`.mirrel9-delete-handle`) on each
widget card in `themes/view/pages.ejs`; the badge (together with `.mirrel9-drag-handle` and the Edit
button) comes from the `action` property on each widget item, stamped by the system helper
`widgetActionRows` / `widgetActionHtml` (`system/helper/editor.js`, automatic through
`context.getWidget(...)`; it contains the handles when `login`, `''` for guests) and printed by the
view as `<%- i.action %>`; `cms-editor.js` (login-only through `cms-footer.ejs`, so guest pages never
load it; the delete part is also only active while the login badge exists) asks for confirmation
with `window.confirm`, then sends `DELETE` with the id from `.grid-item` (`data-mirrel-widget-id` or
`data-id`), shows the status in `[data-mirrel-widget-status]`, and reloads the page on success. The
row is really removed (`DELETE FROM widget WHERE id = ?`); a missing id is answered `404`.

CMS editor notes (`/cms`): the global endpoint for the HTML editors on website pages. Supported
tables: `post` (alias `posts`), `widget` (`widgets`), and `label` (`labels`). `PUT /cms/:table/:id`
updates one editor column according to the body `field` (default `content`; an empty string is
allowed, HTML is cleaned by `cleanHtml()`): the `post` and `widget` tables accept `content`, `title`,
`h1`..`h6`; the `label` table only accepts `content`. A field not supported for that table is
rejected `422`. The `post`/`widget` tables also update `updateBy`/`updateDate`. Access
`admin`/`editor`: besides `Authorization: Bearer <token>`, this endpoint accepts the **session
cookie** `mirrel9.sid` (created by the CMS through `POST /api/v1/auth/session`, middleware
`authenticateSessionOrToken`), so the **Save** button on the Quill editor in `themes/view/posts.ejs`
can save without putting a JWT in the browser. Invalid table/id/field produce `422`/`404`; no login
`401`; other roles `403`.

Clipboard upload notes (`/uploads`): the `POST /api/v1/uploads/clipboard` endpoint is dedicated to
images pasted into the Quill editor. Body `multipart/form-data` with one file in the `image` field
(max 5 MB; type PNG, JPEG, GIF, or WebP, and the file content verified by magic bytes, not by the
client file name/header) plus the text fields `tableName` (required: `post`/`posts` normalized to
`post`, or `widget`/`widgets` normalized to `widget`), `tableField` (optional, default and the only
accepted value: `content`), and `tableId` (required, an existing `post.id` or `widget.id`). The file
is stored at `public/upload/clipboard/<uuid>.<ext>` and served as
`/upload/clipboard/<uuid>.<ext>`, and every successful upload adds one `clipboard` row:
`tableName='post'` or `'widget'`, `tableField='content'`, `tableId` = the record id,
`fileName='<uuid>.<ext>'` (the stored clipboard file name, the same as `filename` in the response),
`presence=1` (default), `inputBy`/`updateBy` = the logged-in user id, and
`publishedDate`/`inputDate`/`updateDate` = `CURRENT_TIMESTAMP` (default). When the INSERT fails, the
file that was already written is removed again. The `201` response contains
`{ id, url, filename, mime, size }` (`id` = the `clipboard` row id). Access `admin`/`editor` through
the `/login` session cookie or a Bearer token: no login `401`, other roles `403`; wrong field/MIME or
content that is not an image `400`; file larger than 5 MB `413`; empty or wrong
`tableName`/`tableField`/`tableId`, or a post that does not exist `422`. The `clipboard` table DDL is
in `system/database/schema.sql` (safe to re-run through `npm run db:setup` because it uses
`CREATE TABLE IF NOT EXISTS`). Runtime files in that folder are ignored by `.gitignore` (the folder
and its `README.md` stay committed). Full contract: `public/upload/clipboard/README.md`.

File manager notes (`/files`): the file manager of the Angular CMS works directly on
`server/public/upload` — the filesystem is the source of truth (no database table). Folder paths in
the API are relative to that root (`''` or omitted = root, so `uploads/images` in the CMS screen is
`folder=images` in the API) and stored files are served by the existing static middleware at
`/upload/<path>`. Access `admin`/`editor` (Bearer token or session cookie): no login `401`, other
roles `403`. `GET /files/folders` returns every folder below the root (`[{ name, path }]`, recursive,
root excluded, dot folders and symlinks skipped); `GET /files?folder=images` returns the files of one
folder (`[{ name, path, folder, extension, mime, size, modified, url }]` + `meta: { folder, total }`,
sorted by name); `POST /files` is a `multipart/form-data` upload of 1..10 files in the `files` field
(max 10 MB each, `jpg/jpeg/png/pdf/docx/xlsx`, verified by magic bytes before anything is written)
plus the optional text part `folder`, with name collisions auto-suffixed (`banner-2.jpg`);
`POST /files/folders` creates a folder (`{ folder?, name }`); `PUT /files` renames one file
(`{ folder?, name, newName }`, the extension must stay in the allowlist); `DELETE /files` deletes
1..50 files (`{ folder?, names[] }`, returns `{ deleted, missing }`, and also removes the matching
`clipboard` rows when the folder is `clipboard`). Every path is validated twice: syntax rules
(`system/helper/storage.js`: no `.`/`..`, no `\ / : * ? " < > |`, no control characters, max 100
characters per name, max 5 folder levels) and a `path.resolve()` containment check inside the upload
root, with symlinks refused. Errors: `409` name already taken, `404` folder/file missing, `413` file
over 10 MB, `422` validation, `400` content that does not match the extension or an unchanged
rename. Runtime upload files are ignored by `.gitignore` (`public/upload/**`, except the sample
`photo.jpg` and `clipboard/README.md`).

### Response format

```json
{
  "success": true,
  "message": "Post list",
  "data": [],
  "meta": { "page": 1, "limit": 10, "total": 0, "totalPages": 0, "hasPrevPage": false, "hasNextPage": false }
}
```

Validation errors return `422` with an `errors` array of `{ field, location, message }`.

### Usage examples

```bash
# Login
curl -X POST http://localhost:3000/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"admin@mirrel9.local\",\"password\":\"Admin#12345\"}"

# Create a page (replace <TOKEN>)
curl -X POST http://localhost:3000/api/v1/pages \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <TOKEN>" \
  -d "{\"name\":\"Tentang Kami\",\"metadataDescription\":\"Company profile\",\"sorting\":1}"

# List every page (including inactive ones) + sub-page filter
curl "http://localhost:3000/api/v1/pages?status=all&pagesId=1" \
  -H "Authorization: Bearer <TOKEN>"

# Create a post attached to page id 1 (replace <TOKEN>)
curl -X POST http://localhost:3000/api/v1/posts \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <TOKEN>" \
  -d "{\"title\":\"Version 9 Release\",\"category\":\"berita\",\"pagesId\":1,\"content\":\"<p>Post body</p>\",\"status\":1}"

# Post list + category filter & search
curl "http://localhost:3000/api/v1/posts?page=1&limit=5&category=berita&search=rilis"

# Posts of one page (relation pages.id = post.pagesId)
curl "http://localhost:3000/api/v1/pages/1/posts?limit=20"

# Clipboard image upload for the Quill editor (replace <TOKEN> and <POST_ID>)
curl -X POST http://localhost:3000/api/v1/uploads/clipboard \
  -H "Authorization: Bearer <TOKEN>" \
  -F "image=@C:\path\to\image.png;type=image/png" \
  -F "tableName=post" -F "tableField=content" -F "tableId=<POST_ID>"
```

## Adding a new feature

1. Add the table to `system/database/schema.sql` (and a seed in `system/database/setup.js` when
   needed).
2. Create a model in `system/model/` that uses `db.query()`.
3. Create an API controller in `system/controller/api/`; for website pages, the built-in system
   controllers are only `web.controller.js` and `auth.controller.js` (custom page variables belong
   in `themes/controller/<view name>.controller.js`, not in a new controller inside `system/`).
4. Register the new route in `system/router/api/` or `system/router/web/`.
5. Create the EJS view in `themes/view/` and reuse the existing partials.
6. When the view needs additional custom variables/queries, add them to
   `themes/controller/<view name>.controller.js` (see the Theme controller section).

Endpoints that relate to a page should copy `/pages/:id/posts`: validate the parent page first, then
force the `pagesId` filter from the parameter (not from the query string).

## Implemented security measures

- `helmet` for standard security headers; CSP is intentionally disabled
  (`contentSecurityPolicy: false`) so views are free to load assets from external CDNs (Bootstrap,
  Quill, fonts, images, iframes). If CSP should be enabled again, configure its allowlist in
  `server.js`.
- Iframe framing: helmet `frameguard` is disabled (`frameguard: false`) and replaced by
  `FRAME_ANCESTORS` in `.env` (`Content-Security-Policy: frame-ancestors ...`):
  - `*` or empty (default) -> the `frame-ancestors` CSP header is **not** sent, so the website may
    be displayed in an `<iframe>` of any outside page, including local `file://` pages (e.g.
    `iframe.html` opened straight from the file manager) and the Angular CMS Home screen
    (`http://localhost:4200`).
  - a space-separated origin list (e.g. `FRAME_ANCESTORS="'self' http://localhost:4200
    https://cms.example.com"`) -> only those origins may frame it (recommended for production when
    the website is only used inside the CMS).
  - `none` -> `frame-ancestors 'none'` (no framing at all).
  The active mode is printed at startup: `[APP] Iframe framing: ...`.
  Note: to log in inside an iframe from a cross-site origin (not `localhost`/the CMS), set
  `SESSION_COOKIE_SAMESITE=none` in `.env` (default `lax`) and reach the website over HTTPS (directly
  or through a reverse proxy + `TRUST_PROXY`); on plain HTTP the cookie automatically falls back to
  `SameSite=Lax` so a cross-site iframe shows up as a guest.
  Preview URL bridge: `/system/js/cms-editor.js` (source `system/public/js/cms-editor.js`; the first
  part of that script is the preview bridge) is printed by
  `system/view/admin/partials/cms-footer.ejs` (global `cmsFooter`, login-only) on every logged-in
  page. While the website is framed in an `<iframe>` (Angular CMS Home screen), the script sends
  `{ type: 'mirrel9:preview-url', url: location.href }` to the parent through `postMessage` once the
  page is ready, on every `history.pushState`/`replaceState`/`popstate`/`hashchange`, and when the
  CMS asks for it with `{ type: 'mirrel9:preview-url-request' }`; the parent must validate
  `event.origin` + `event.source` before using the value. The same script also sends
  `{ type: 'mirrel9:open-widget-request', id }` when the **Edit** button of a widget card in
  `themes/view/pages.ejs` is clicked (selector `[data-mirrel-action="edit-widget"]`, id from
  `data-mirrel-widget-id` / `data-id` of the `.grid-item` card / `data-mirrel-widget-data`), so the
  CMS opens the widget edit modal (`openWidgetModal(id)` on the Home screen). That Edit button is
  not static markup in the view: it is part of `widgets[].action` stamped by the system helper
  `widgetActionHtml(id)` (`system/helper/editor.js`, automatic through `context.getWidget(...)`), so
  it only exists while logged in - guests never receive it (editing a widget needs a login session).
  No secret data is sent, and outside an iframe (opened directly) the script does nothing.
  This script is login-only (revision of `cms-footer.ejs`): its `<script>` tag lives in `cms-footer`
  (global `cmsFooter`; `''` for guests), so guest pages never load it and URL reporting runs while
  the website session is logged in - inside the Angular CMS `<iframe>` that session is set by
  `POST /api/v1/auth/session`. `/system/js/cms-editor.js` MUST stay in the system folder
  (`system/public/js/`); `server.js` still lists it in `PUBLIC_SYSTEM_ASSETS` together with
  `/styles/drag-and-drop.css`, so the URL is still directly fetchable - the login-only tag in
  `cms-footer.ejs` gates the load. The script guards itself against double loading
  (`window.__mirrel9CmsEditorLoaded`), so a template that adds its own `<script>` tag stays safe.
- `cors` with limited credentials: only `CMS_URL`/`CORS_ORIGINS` origins may send the website session
  cookie (`Access-Control-Allow-Credentials: true`), other origins still get `*` without
  credentials; JSON/urlencoded body size limit (`1mb`).
- Passwords are hashed with `bcryptjs` (10 salt rounds).
- JWT authentication for the REST API + role restrictions (`admin`, `editor`).
- Website login uses a session (`express-session`): `httpOnly` cookie, `sameSite` from
  `SESSION_COOKIE_SAMESITE` (`lax` default, `none` for cross-site iframes), `secure` in production or
  when `sameSite=none`, the session id is regenerated by `storeSessionUser()` when the CMS calls
  `POST /api/v1/auth/session`, and login/logout redirects only go to the `CMS_URL` origin (no
  user-supplied redirect parameter).
- Input validation with `express-validator`.
- Clipboard upload: only `admin`/`editor` roles, field `image`, 5 MB maximum size, image type
  verified from magic bytes, UUID file name (the original client name is ignored), the file is kept
  in memory until validation passes, and `tableName`/`tableField`/`tableId` are validated (only
  `post`/`content` with an existing `post.id`) before the file or the `clipboard` row is written.
- Post content is sanitized with `sanitize-html` before saving.
- SQL queries always use parameter binding (anti SQL injection).
- Internal errors do not leak stack traces when `NODE_ENV=production`.
