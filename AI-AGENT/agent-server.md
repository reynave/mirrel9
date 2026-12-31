# AI Agent Handbook - CMS MIRREL 9 (server)

> **Scope:** everything inside `server/`. Read this file before adding, changing, or deleting code.
> These rules describe how the project *already* works; follow them unless the human explicitly
> overrides a rule. When in doubt, inspect the closest existing file and copy its pattern.

---

## 1. What this project is

CMS MIRREL 9 is a starter CMS running as **one Express 5 app** with three entry points:

| Entry point | Base path | Renderer | Purpose |
| --- | --- | --- | --- |
| REST API | `/api/v1` | JSON | Auth (JWT) + page/post CRUD + health check |
| Public website | `/` | EJS (SSR) | Home page, post list/detail, page (navigator) detail |
| Installation wizard | `/install` | EJS (SSR) | Creates the database, admin account, writes `.env` |

An agent working here must keep all three layers consistent, secure, and predictable.

---

## 2. Stack (verified in `package.json` and `node_modules`)

| Concern | Package | Version | Notes |
| --- | --- | --- | --- |
| Runtime | Node.js + **CommonJS** | >= 22.12.0 | `require()` / `module.exports` only, no ESM, no TypeScript. The floor comes from the installed `sanitize-html` 2.18.2 (`engines.node >= 22.12.0`; transitive `htmlparser2` 12.0.0 needs `>= 20.19.0`, `express` 5.3.0 needs `>= 18`). Verified on Node v24.24.0. `package.json` has **no** `engines` field, so `npm install` on an older Node only prints `EBADENGINE` warnings - run `node -v` first and use Node 22 LTS or 24 LTS |
| HTTP | `express` | ^5.2.1 | Express 5; this project still wraps handlers with `asyncHandler` |
| Views | `ejs` | ^7.0.2 | `themes/view/` is the only view root (`app.set('views', ...)`) |
| Database | `mysql2/promise` | ^3.22.5 | Connection pool, `dateStrings: true` |
| Auth | `jsonwebtoken` | ^9.0.3 | Bearer token, stateless |
| Passwords | `bcryptjs` | ^3.0.3 | 10 salt rounds |
| Validation | `express-validator` | ^7.3.2 | Rules live in `system/validation/*.validation.js`, result handled by `system/middleware/validate.middleware.js` |
| Security | `helmet` ^8.2.0, `cors` ^2.8.6, `sanitize-html` ^2.18.2 | - | `helmet` security headers only; CSP intentionally disabled (`contentSecurityPolicy: false` in `server.js`) so views can load any external CDN (Bootstrap CSS, Quill CSS/JS, fonts, images, embed iframes) with no allowlist; no `<meta>` CSP in views. `frameguard: false` + `FRAME_ANCESTORS`-driven framing: `*`/empty (default) sends **no** `frame-ancestors` header so any outside page (including local `file://` pages, origin `null`) and the Angular CMS can embed the site in an `<iframe>`; an explicit origin list (e.g. `'self' http://localhost:4200`) sends `Content-Security-Policy: frame-ancestors <list>`, `none` sends `frame-ancestors 'none'` |
| Config | `dotenv` | ^17.4.2 | Loaded by `server.js` and `system/database/setup.js` |
| Upload | `multer` | ^2.2.0 | `memoryStorage` in `system/middleware/upload.middleware.js`, wired to `POST /api/v1/uploads/clipboard` (single field `image` + `tableName`/`tableField`/`tableId`, 5 MB, PNG/JPEG/GIF/WebP by magic bytes; inserts a `clipboard` row) for the Quill editor clipboard paste; see `public/upload/clipboard/README.md` |
| Dev | `nodemon` | ^3.1.14 | `npm run dev` |

There is **no automated test suite** and no linter/build step. `npm test` is a placeholder that
exits with code 1. "Done" therefore means: syntax-checked, server booted, endpoints/pages
smoke-tested.

---

## 3. Non-negotiable rules

### 3.1 Layering: router -> controller -> model

```
system/router/**       HTTP wiring only: paths, middleware order, controller handler
system/validation/**   express-validator rule sets per resource (list/id/create/update)
system/controller/**   request/response logic: read req, call model, render or send JSON
system/model/**        SQL only: parameterized queries, returns plain rows/objects
system/helper/**       pure utilities: response format, pagination, slug, sanitize, jwt, password, format, label, post, widget
system/middleware/**   cross-cutting concerns: auth, validation result, 404 + error handler
themes/controller/**   theme controllers per view: custom locals + manual DB queries (user-editable)
themes/view/**         EJS templates + partials (must stay SQL-free)
install/**      fully isolated subsystem (own router, views, CSS, helpers)
```

* A controller must never contain raw SQL; a model must never call `res.*`.
* A router must never contain business logic. It only lists the path, the middleware order, and
  the controller handler; validator chains belong in `system/validation/*.validation.js`.
* One router file maps to exactly one controller (`page.router.js` -> `pageController` only);
  never call two controllers from the same router file.
* An EJS view must never run SQL or query the database. Custom view variables that need a query
  belong in `themes/controller/<view>.controller.js` (`context.db.query` / `context.models` /
  `context.label` / `context.post` / `context.widgets`), which returns plain data merged into the
  view locals.
* **All code, comments, documentation, and UI copy must be written in English** (JSDoc, inline
  comments, EJS `<%# ... %>` blocks, developer-facing logs/errors, API/validation messages, EJS page
  copy). English is the primary language of this project: never add new Indonesian text. Legacy
  Indonesian strings that still exist in runtime copy (API messages, `/install` views, demo seed
  data) are translated to English when the file is touched. Apply this to every new or modified file
  and update comments in files you touch.

### 3.2 Handlers and errors

* Wrap every async controller/handler with `system/helper/asyncHandler.js`.
* Throw `system/helper/httpError.js` (`new HttpError(status, message, errors?)`) for expected failures:
  `400` invalid request, `401` missing/invalid token, `403` wrong role, `404` missing resource,
  `409` duplicate, `422` validation.
* Never send a response from two places. Return once and let `system/middleware/error.middleware.js`
  format failures.
* Do not leak stack traces or raw DB errors to clients. The error middleware already maps
  `ER_DUP_ENTRY` -> 409, DB connection errors -> 503, invalid JSON body -> 400.

### 3.3 Responses

Use `system/helper/response.js` only:

```js
const { success, created, fail } = require('../../helper/response');

return success(res, data, 'Message');                // 200 { success, message, data }
return success(res, rows, 'List', buildMeta({...})); // 200 + meta
return created(res, post, 'Created');                // 201
return fail(res, 404, 'Not found');                  // 404 { success: false, message }
```

Never call `res.json(...)` directly in a controller. Keep the envelope:
`{ success: true, message, data, meta? }` or `{ success: false, message, errors? }`.

### 3.4 Database access

* Always `db.query(sql, params)` from `system/model/db.js` with `?` placeholders.
* Never interpolate user input into SQL. Dynamic column names must come from a whitelist
  (see `UPDATE_ALLOWED_FIELDS` in `system/model/post.model.js`).
* `db.query` uses `pool.query`, not `pool.execute`, so `LIMIT ?` / `OFFSET ?` work. Keep it that way.
* `db.query` returns rows for SELECT and the raw `ResultSetHeader` for INSERT/UPDATE/DELETE
  (that is why models read `result.insertId` / `result.affectedRows`).
* New tables/columns: update `system/database/schema.sql` first (single source of truth), then
  `system/database/setup.js` for seed data. Mention the migration step in your summary.

### 3.5 Sanitization and escaping

* Post HTML: `cleanHtml()` before insert/update. Plain text (title, h1-h6, img, search, category):
  `cleanText()`. Both live in `system/helper/sanitize.js` and are the single source of truth for what
  survives a save (`agent-cms.md` section 8.4 has the same allowlist written for theme authors):
  * Tags kept by `cleanHtml()`: `p`, `br`, `strong`, `b`, `em`, `i`, `u`, `s`, `blockquote`,
    `h1`..`h6`, `ul`, `ol`, `li`, `a`, `img`, `figure`, `figcaption`, `code`, `pre`, `hr`, `table`,
    `thead`, `tbody`, `tr`, `th`, `td`.
  * Attributes kept: `a` -> `href`, `title`, `target`, `rel` (every `<a>` is rewritten to
    `rel="noopener noreferrer"`); `img` -> `src`, `alt`, `title`, `width`, `height`; `code` -> `class`.
  * URL schemes: `http`, `https`, `mailto` only.
  * Anything else (`div`, `span`, `section`, `article`, `header`, `footer`, `nav`, `iframe`, `video`,
    `audio`, `picture`, `svg`, `style`, `script`, `form`, `input`, `button`, `id`, `style`, `data-*`,
    `class` outside `code`) is stripped on save while the inner text is kept (`script`/`style` lose
    their text too). Keep layout wrappers and embeds in the EJS view, never in
    `post.content`/`widget.content`.
  * `cleanText()` keeps no tags at all; the EJS global `plainText` (set in `server.js`) is the same
    function.
* EJS: `<%= %>` for any user data, `<%- %>` only for `include()` and already-sanitized
  `post.content`.
* No Content Security Policy: `server.js` calls
  `helmet({ contentSecurityPolicy: false, frameguard: false })`, so
  views are free to load any external CDN (Bootstrap CSS in `partials/head.ejs`, Quill CSS/JS
  from jsDelivr, fonts, images, embed iframes). Keep `helmet` enabled for its other headers
  (X-Content-Type-Options, Referrer-Policy, HSTS, etc.) and never add a
  `<meta>` CSP to a view.
* Framing (`X-Frame-Options` replaced): the Angular CMS (`../mirrel9-cms-ng21`, dev server
  `http://localhost:4200`) embeds the site in an `<iframe>` on its Home screen, and outside pages
  (e.g. the root `iframe.html`, opened over `file://` or from any other origin) may embed it too.
  `frameguard` is off and `server.js` reads `process.env.FRAME_ANCESTORS`:
  * `*` or empty (default): **no** `Content-Security-Policy` header is sent, so every ancestor is
    allowed — including a `file://` page (`null` origin, which CSP wildcard `*` cannot match).
  * explicit list (`FRAME_ANCESTORS="'self' http://localhost:4200 https://cms.example.com"`):
    `Content-Security-Policy: frame-ancestors <list>` is sent; only those origins may frame.
  * `none`: `Content-Security-Policy: frame-ancestors 'none'`.
  Only `frame-ancestors` (and only in the list/`none` modes) is sent — no other CSP directive — so
  external CDNs stay allowed. The effective mode is logged at startup (`[APP] Iframe framing: ...`).
  Session cookie options are computed per request by `getSessionCookieOptions(req)`: `SameSite`
  comes from `SESSION_COOKIE_SAMESITE` (`lax` default, `strict`, `none`); with `none` the cookie is
  `SameSite=None; Secure` only on HTTPS requests (`req.secure`; set `TRUST_PROXY` behind a TLS
  proxy) so login works inside a cross-site iframe, and falls back to `SameSite=Lax` without
  `Secure` on plain HTTP because `express-session` refuses to send a `Secure` cookie over HTTP.
* CORS: `server.js` registers a `cors()` delegate. `Access-Control-Allow-Origin` is **reflected**
  together with `Access-Control-Allow-Credentials: true` only for origins in `CORS_ORIGINS`
  (default: origin `CMS_URL` from `system/helper/cms.js` + `http://127.0.0.1:4200`); every other
  origin keeps the old `*` response **without** credentials. This is what lets the Angular CMS
  login call `POST /api/v1/auth/session` with `withCredentials: true` and store `mirrel9.sid`.
* Third-party assets are written directly as markup with pinned version + SRI `integrity`:
  Quill 2.0.3 CSS Snow (`quill.snow.css`), the Quill JS (`quill.js`),
  `<link rel="stylesheet" href="/system/styles/quill-editor-custom.css">` (widget classes from
  `quill-editor.ejs`: `.editor-widget`, `.editor-shell`, `.editor-actions`, `.editor-status`,
  `.editor-output`, and from `contenteditable.ejs`: `.post-inline-widget`, `.post-inline-editor`,
  `.post-inline-status`), `<script src="/system/js/cms-editor.js?v=<n>" defer></script>`,
  `<link rel="stylesheet" href="/system/styles/drag-and-drop.css">` and
  `<script src="/env.js"></script>` live in `system/view/admin/partials/cms-footer.ejs`
  (internal system partial). The widget grid CSS `/system/styles/drag-and-drop.css`
  (`.row.grid` / `.grid-item` / `.mirrel9-drag-handle` / `.mirrel9-delete-handle` / `.mirrel9-edit-button` widget markup of `themes/view/pages.ejs`)
  is linked from that same partial only: `themes/view/partials/head.ejs` no longer loads it,
  `cms-editor.js` or `/env.js` (that partial keeps only Bootstrap CSS + `/assets/style.css`), so
  guests receive none of them. `server.js` still lists `/system/styles/drag-and-drop.css` and
  `/system/js/cms-editor.js` in `PUBLIC_SYSTEM_ASSETS` (direct URL fetch works without login; the
  login-only tag gates the load), and `/system/js/cms-editor.js` MUST stays inside
  `system/public/js/`. `cms-footer.ejs` (no inline script) reaches `<body>` only when `login` is
  true: `server.js` renders the partial once at startup and sends it as `res.locals.cmsFooter`
  (the markup when `login` is true, `''` for guests), so any view prints `<%- cmsFooter %>`
  before `</body>` with no `if (login)` wrapper (`themes/view/posts.ejs`,
  `themes/view/pages.ejs`, `themes/view/home.ejs`). `asLogin` replaces every editable post field when the request is logged in (so
  the HTML page and `?data=json` both carry the widgets; guests keep the raw values):
  `post.content` uses `system/view/admin/partials/quill-editor.ejs` (full toolbar), and
  `post.title` + `post.h1`..`h6` use `system/view/admin/partials/contenteditable.ejs` (inline
  contenteditable, saved via Ctrl+S, no Quill simple toolbar). The theme view only prints
  `<%- post[field] %>` and never writes `contenteditable` markup itself. Each
  `[data-mirrel-editor]` holder has a unique random `id`, `data-mirrel-editor-field`, and is
  seeded from its own textContent (the field value) plus
  `mirrel-data-json="{id, table, field}"`; each `[data-mirrel-contenteditable]` holder has the
  same unique/random `id` + `mirrel-data-json` pattern inside a
  `[data-mirrel-contenteditable-widget]` wrapper with `[data-inline-status]`.
  A library can be vendored under `public/assets/vendor/` when an offline copy is
  wanted. Prefer explicit `https://` URLs for external assets.
* Upgrade a library by editing its `<script>`/`<link>` tag
  (`system/view/admin/partials/cms-footer.ejs` for Quill, `partials/head.ejs` for Bootstrap) and
  recomputing the `sha384` `integrity` hash in the same change — a stale hash makes the browser
  reject the file.
* If CSP is ever re-enabled, remember: Quill loads its Snow CSS from jsDelivr and post content may
  contain external images/links; add the needed directives or vendor the assets locally. Quill
  output is HTML (`quill.getSemanticHTML()`) and still goes through `cleanHtml` like any other
  post HTML.

### 3.6 Secrets and files

* Never commit or log secrets. `.env` is git-ignored; use `.env.example` as documentation.
* Do not touch `node_modules/` or hand-edit `package-lock.json`.
* Do not delete `install/installed.lock` unless the task is explicitly "allow reinstall".

### 3.7 Dependencies

* Do not add a package unless it is already in `package.json` or the human approves it.
  Prefer Node built-ins (`path`, `crypto`, `fs/promises`) and existing helpers.

---

## 4. Language and style conventions

* **Code, comments, console logs, documentation, and UI copy: English.** `server.js` is already
  fully English - keep it that way. English is the primary language of this project.
* **API responses are English.** Controller messages, validation errors, and middleware errors are
  English (e.g. `'Post not found'`, `'Post title is required'`). A few non-API strings are still
  legacy Indonesian copy (the `/install` wizard views, theme view text, demo seed data, and the
  `[WEB]` log lines in `system/helper/theme.js`); translate the strings you touch and never add new
  Indonesian text. Do not half-translate a single file - a full localization is an explicit task
  (see section 3.1).
* Formatting: 2-space indent, single quotes, semicolons, trailing commas in multi-line literals,
  `const` + arrow functions for handlers, JSDoc on exported model/helper functions.
* Log prefixes already in use: `[APP]`, `[DB]`, `[WEB]`, `[ERROR]`, `[SETUP]`. Reuse them.
* File naming: `*.router.js`, `*.controller.js`, `*.model.js`, `*.middleware.js`,
  `*.validation.js`; helpers use camelCase (`asyncHandler.js`, `httpError.js`).
* Controller handler names must describe the action, never Laravel-style placeholders:
  `list` (GET collection), `detail` (GET one), `create` (POST insert), `update` (PUT),
  `remove` (DELETE). Non-CRUD handlers use a real verb/noun: `home` (landing view),
  `check` (health), `login`, `logout`, `profile`. Never use `index`, `show`, `store`, `destroy`.
  The router must call exactly that name (`pageController.create`, not `pageController.store`).

---

## 5. Repository map

| Path | Responsibility | Touch it when... |
| --- | --- | --- |
| `server.js` | Bootstrap: dotenv, helmet, cors, body parsers, static, global view locals, routers, 404/error handlers, DB ping, graceful shutdown. Also defines the global API base URL `const apiUrl = '/api/v1'` (same prefix as `router.use('/api/v1', apiRouter)` in `system/router/index.js`), registers `global.apiUrl`, mirrors it to `res.locals.apiUrl` (all EJS views), and serves it to browsers as `GET /env.js` (`application/javascript`, `Cache-Control: no-store`, body `const apiUrl = '/api/v1';` + `window.apiUrl = apiUrl;`), loaded by `system/view/admin/partials/cms-footer.ejs` (login-only, via the global `cmsFooter`) with `<script src="/env.js"></script>` | changing global middleware, static config, startup/shutdown behavior, or the REST API base URL |
| `system/router/index.js` | Mounts `/api/v1` and `/` | adding a whole new route group |
| `system/router/api/index.js` | Mounts `/health`, `/auth`, `/pages`, `/posts`, `/widgets`, `/themes`, `/cms`, `/uploads`, `/files` | adding a new API resource |
| `system/router/web/index.js` | `/`, `/:pageSlug`, `/:pageSlug/:postSlug`, `/post`, `/post/:slug`, legacy `/p/:url` + `/artikel` redirects, mounts `loadSessionUser`, `loadNavigation`, and `auth.router.js` (before the catch-all) | adding a public page |
| `system/router/web/auth.router.js` | `GET /login` (302 to `<CMS_URL>/login`), `POST /logout` (destroy website session, 302 to `<CMS_URL>/logout`); the website has no EJS login form | website login/logout redirect routes |
| `system/helper/cms.js` | `DEFAULT_CMS_URL` (`http://localhost:4200`), `getCmsUrl()` (reads `CMS_URL`, trailing slashes stripped), `getCmsLoginUrl()`, `getCmsLogoutUrl()` | target of the `/login` + `/logout` + `requireSessionUser` redirects and the credentials CORS origin |
| `system/router/api/page.router.js` | The `/pages` routes only (`GET /`, `GET /:id/posts`, `GET /:id/widgets`, `GET /:id`, `POST /`, `PUT /:id`, `DELETE /:id`), one line each, no validator chains inline | adding/changing a page route |
| `system/validation/page.validation.js` | `listRules`, `idRule`, `optionalFieldRules`, `createRules`, `updateRules` for `/pages` | changing page request validation |
| `system/router/api/post.router.js` | The 5 `/posts` routes only, one line each, no validator chains inline | adding/changing a post route |
| `system/validation/post.validation.js` | `listRules`, `idRule`, `optionalFieldRules`, `createRules`, `updateRules` for `/posts` | changing post request validation |
| `system/router/api/widget.router.js` | The `/widgets` routes only (`POST /`, `GET /:id`, `PUT /sorting`, `PUT /:id`, `DELETE /:id`); protected by `authenticateSessionOrToken` + `authorize('admin','editor')`; `PUT /sorting` is declared before `PUT /:id` so "sorting" is not read as an id | adding/changing a widget route |
| `system/router/api/theme.router.js` | The `/themes` routes only (`GET /` = template names for `pages.themes`); protected by `authenticateSessionOrToken` + `authorize('admin','editor')` | adding/changing a theme route |
| `system/validation/widget.validation.js` | `idRule` (`:id` integer >= 1), `optionalFieldRules`, `createRules` (`category` required, `title`/`href` optional text max 250, `pagesId`, `sorting`, `status`, `publishedDate`, `h1`..`h6`, `img`, `content`), `updateRules`, `sortingRules` (`category` required, non-empty `items` array of `{ id >= 1, sorting 0-32767 }`) for `/widgets` | changing widget request validation |
| `system/router/api/cms.router.js` | The `/cms` routes only (`GET /`, `GET /:table/:id`, `PUT /:table/:id`); all protected by `authenticateSessionOrToken` + `authorize('admin','editor')` | adding/changing a CMS editor route |
| `system/router/api/upload.router.js` | The `/uploads` routes only (`POST /clipboard`); protected by `authenticateSessionOrToken` + `authorize('admin','editor')`; runs `uploadClipboardImage` (multer) -> `clipboardRules` -> `validate` -> `uploadController.clipboard` | adding/changing an editor upload route |
| `system/router/api/file.router.js` | The `/files` routes only (file manager on `public/upload`): `GET /folders`, `GET /` (`?folder=`), `POST /` (multipart `files` + text part `folder`), `POST /folders`, `PUT /` (rename), `DELETE /` (body `{ folder?, names[] }`); all protected by `authenticateSessionOrToken` + `authorize('admin','editor')`; `POST /` runs `uploadFiles` (multer) -> `uploadRules` -> `validate` -> `fileController.upload` | adding/changing a file manager route |
| `system/validation/cms.validation.js` | `recordParamRules` (`:table` alias whitelist + numeric `:id`), `updateRules` (`content` required string, empty allowed) | changing CMS editor validation |
| `system/validation/upload.validation.js` | `TABLE_NAMES` (`post`, `posts`, `widget`, `widgets`), `TABLE_FIELDS` (`content`), `clipboardRules` (multipart text fields `tableName`, optional `tableField`, integer `tableId` >= 1; runs after multer) | changing clipboard upload validation |
| `system/validation/file.validation.js` | `MAX_DELETE_NAMES` (50), `listRules` (`?folder` optional), `uploadRules` (multipart text part `folder` optional), `createFolderRules` (`folder?`, `name`), `renameRules` (`folder?`, `name`, `newName`), `deleteRules` (`folder?`, `names[]` 1..50); path/name syntax rules come from `system/helper/storage.js` (`folderProblem`/`nameProblem`) | changing file manager request validation |
| `system/controller/api/*` | JSON handlers (health, auth, page CRUD + page posts/widgets, post CRUD, `widget.controller.js` create + detail + update + remove + `updateSorting`, `theme.controller.js` `themes/view/*.ejs` name list, CMS content editor, `upload.controller.js` clipboard image upload + `clipboard` row insert, `file.controller.js` file manager on `public/upload`: `folders`, `list`, `upload`, `createFolder`, `rename`, `remove`) | API behavior changes |
| `system/controller/web/*` | Built-in SSR handlers only: `web.controller.js` (landing `/`, page detail, legacy redirect, post list/detail) plus auth handlers (`auth.controller.js`: `redirectToLogin` for `GET /login`, `logout` for `POST /logout`). Do NOT add new custom page controllers here — custom variables go in `themes/controller/<view>.controller.js` | page data/locals changes |
| `system/model/db.js` | Pool + `query`, `testConnection`, `closePool` | connection tuning only |
| `system/model/user.model.js` | `findByEmail`, `findById`, `create`, `emailExists` | user queries |
| `system/model/page.model.js` | `findAll`, `findById`, `findBySlug`, `findByUrl`, `findLandingPage`, `findNavigation`, `create`, `update`, `remove`, `urlExists`, `slugExists`, `hasChildren` | page (`pages` table) queries |
| `system/model/post.model.js` | `findAll`, `findById`, `findBySlug(slug, { pagesId })`, `countByPage`, `create`, `update`, `remove`, `slugExists`; every SELECT joins `pages.slug AS pageSlug` | post (`post` table) queries |
| `system/model/label.model.js` | `findAll`, `findById`, `findByName`, `createIfMissing`, `fillEmptyContent` (`label` table: `id`, `name`, `content`, `href`) | label queries |
| `system/model/widget.model.js` | `findAll`, `findByCategory(category, { status, pagesId })`, `findById`, `create`, `createIfMissing`, `update`, `updateSortingByCategory(category, items, updateBy)` (single `UPDATE ... SET sorting = CASE id ... WHERE category = ? AND id IN (...)` plus `updateBy`/`updateDate`), `remove`; columns include `h1`..`h6`, `title`, `content`; every SELECT joins `pages.slug AS pageSlug` | widget (`widget` table) queries |
| `system/model/cms.model.js` | Table registry/aliases + editable columns (`fields`): `post/posts` and `widget/widgets` -> `content`, `title`, `h1`..`h6`; `label/labels` -> `content`; `resolveTable`, `resolveField(table, field)` (empty -> `content`), `findById`, `updateField(table, id, field, content, userId)` (one column + `updateBy`/`updateDate` for post/widget), `updateContent` (wrapper for the `content` column) | CMS editor content queries |
| `system/model/clipboard.model.js` | `create({ tableName, tableField, tableId, fileName, inputBy, updateBy })` (INSERT into `clipboard`, DB defaults for `publishedDate`/`presence`/`inputDate`/`updateDate`) and `findById`, `removeByFileNames(fileNames)` (DELETE by `fileName`, used when the file manager deletes files from the `clipboard` folder) | clipboard upload log queries |
| `system/middleware/auth.middleware.js` | `authenticate`, `authenticateSessionOrToken` (Bearer JWT or `req.session.user` from the website session bridge `POST /api/v1/auth/session`), `optionalAuthenticate`, `authorize(...roles)` | auth rules |
| `system/middleware/upload.middleware.js` | `MAX_FILE_SIZE` (5 MB) and `uploadClipboardImage` (multer `memoryStorage`, single field `image`, image MIME filter for PNG/JPEG/GIF/WebP, multer `LIMIT_FILE_SIZE` -> `HttpError(413)`, wrong field/count/other -> `HttpError(400)`), plus `MAX_UPLOAD_FILES` (10), `MAX_UPLOAD_FILE_SIZE` (10 MB) and `uploadFiles` (multer `memoryStorage`, `array('files', 10)`, extension filter jpg/jpeg/png/pdf/docx/xlsx, `LIMIT_FILE_SIZE` -> `HttpError(413)`, `LIMIT_FILE_COUNT`/`LIMIT_UNEXPECTED_FILE` -> `HttpError(400)`) | clipboard image and file manager upload rules |
| `system/middleware/session.middleware.js` | `SESSION_COOKIE_NAME`, `DEFAULT_SESSION_EXPIRES_HOURS` (168), `DEFAULT_SESSION_SAMESITE` (`lax`), `getSessionExpiresHours()` (reads `SESSION_EXPIRES_HOURS`, hours), `getSessionMaxAgeMs()` (`cookie.maxAge`), `getSessionSameSite()` (reads `SESSION_COOKIE_SAMESITE`: `lax`/`strict`/`none`, invalid -> `lax`), `getSessionCookieOptions(req)` (per-request `express-session`/`clearCookie` options: `lax`/`strict` -> `secure` only when `NODE_ENV=production`; `none` -> `SameSite=None; Secure` on HTTPS (`req.secure`) else fallback `SameSite=Lax` without `Secure`, since express-session drops Secure cookies over HTTP), `loadSessionUser` (`req.session.user` -> `res.locals.sessionUser`), `storeSessionUser(req, user)` (`req.session.regenerate()` -> `req.session.user = { id, name, email, role, loginAt }` -> `req.session.save()`, used by `POST /api/v1/auth/session`), `destroySession(req, res)` (`req.session.destroy()` + `clearCookie` with the same cookie attributes, used by `POST /logout` and `DELETE /api/v1/auth/session`), `requireSessionUser` (redirect to `<CMS_URL>/login` via `getCmsLoginUrl()`) | website login/session rules |
| `system/middleware/navigation.middleware.js` | Loads visible pages (`findNavigation`) into `res.locals.navigationRows` (flat rows) + `res.locals.navigation` (tree); `getNavigationRows(res)` reuses them | menu behaviour |
| `system/middleware/validate.middleware.js` | express-validator result -> `HttpError(422)` with `{ field, location, message }` | validation envelope |
| `system/middleware/error.middleware.js` | 404 handler + centralized error mapping (JSON vs EJS) | error mapping |
| `system/helper/response.js` | `success`, `created`, `fail` | response envelope |
| `system/helper/pagination.js` | `getPagination(query, opts)`, `buildMeta({ page, limit, total })` | pagination rules |
| `system/helper/slug.js` | `slugify`, `uniqueSlug(value, isTaken, { fallback = 'post' })` | slug behavior |
| `system/helper/sanitize.js` | `cleanHtml`, `cleanText` (sanitize-html) | allowed tags/attributes |
| `system/helper/navigation.js` | `pageHref`, `buildNavigation`, `findBreadcrumb` (reads the `pages` table) | menu/breadcrumb rules |
| `system/helper/label.js` | `get(name, fallback = '')` -> `content`; missing row is auto-inserted with `content` = `fallback` (or `name` when fallback empty), blank content is filled with that default, DB error returns default without insert. `row(name)` -> full row or null, `all()` -> `{ name: content }` or `{}` on DB error. Exposed as callable `context.label` (alias `context.helpers.label`), with `.get`, `.row`, `.all` | label lookup + auto-seed rules |
| `system/helper/post.js` | `post(key, options)` -> one post object or `null`; default key is a URL slug (exact slug, then `slugify(key)`); if missing, auto-inserts a default post with that slug (`title` = key, `h1` = title, `status` = 1, `pagesId` = 0). Numeric / `by: 'id'` -> `post.id` (read only), `by: 'category'` -> first matching category (read only), default `status = 1`, optional `pagesId`; DB error -> `null`. `post.all(options)` -> array of posts (`postModel.findAll`, default `status = 1`, DB error -> `[]`). Exposed as callable `context.post` (alias `context.helpers.post`) | theme controller post lookup/auto-insert |
| `system/helper/widget.js` | `widgets(category = '', options = {})` -> array of active (`status = 1`) widget rows for that `category` (`WHERE category = ?`), ordered `sorting ASC, id ASC`; a non-empty category with no rows auto-inserts one default widget (`title` = category, `h1` = title, `status` = 1, `sorting` = 999) and returns it in the array; empty category = all active widgets; options `{ status, pagesId, login, table }` (`pagesId` also includes global widgets with `pagesId IS NULL`; `login: true` passes rows through `asLoginWidgets`, `table` sets the CMS editor alias); every returned row also carries `action` (`widgetActionHtml(row.id)` when `login` is true, `''` for guests) so views print `<%- item.action %>` with no login branch; DB error -> `[]`. Exposed as callable `context.widgets` (alias `context.helpers.widgets`, `.all`) | theme controller widget lookup/auto-insert |
| `system/helper/editor.js` | `EDITOR_FIELDS` = `content`, `title`, `h1`..`h6`; `CONTENTEDITABLE_FIELDS` = `title`, `h1`..`h6`; `POST_TABLE` = `posts`; `WIDGET_TABLE` = `widgets`; `renderEditorWidget(post, { field, table })` -> full-toolbar Quill widget HTML (locals `post`, `field`, `value`, `table`; `quill-editor.ejs`); `renderContentEditableWidget(post, { field, table })` -> inline contenteditable widget HTML (locals `post`, `field`, `value`, `table`; `contenteditable.ejs`); `asLogin(dataReturn)` -> theme controller locals for view/JSON: when `dataReturn.login` is true and `dataReturn.post` exists returns a copy with every editable field replaced by its widget markup (`post.content` -> Quill, `post.title`/`post.h1`..`h6` -> contenteditable, metadata table `posts`); `asLoginWidgets(widgets, { login, table })` -> same conversion for an array of widget rows (metadata table `widgets`, original array returned when `login` false / empty / render failure) and stamps every row's `action`; `widgetActionHtml(id)` -> login-only widget card markup (`mirrel9-drag-handle` + `mirrel9-delete-handle` + Edit button, handles only for a non-numeric id); `widgetActionRows(widgets, login)` -> maps rows to `{ ...row, action }` (`''` for guests); `widgetAddActionHtml(category, login)` -> login-only **Add Widget** action bar markup (`.mirrel9-cms-widget-actions` wrapper + `<button type="button" class="mirrel9-btn-primary" data-mirrel-action="add-widget" data-mirrel-widget-category="<category>">Add <category></button>` + `<span data-mirrel-widget-status role="status" aria-live="polite"></span>`), `''` when `login` is false/omitted, second argument also accepts `{ login, label, pagesId }` (`label` = custom button text, `pagesId` -> `data-mirrel-pages-id`), category/label HTML-escaped, default category `pagesWidgets`; never mutates the original rows, never throws. Registered as `global.asLogin` / `global.asLoginWidgets` / `global.widgetActionHtml` / `global.widgetActionRows` / `global.widgetAddActionHtml` in `server.js` and exposed as `context.asLogin` / `context.asLoginWidgets` / `context.widgetActionHtml` / `context.widgetActionRows` / `context.widgetAddActionHtml` (login pre-filled from `res.locals.login`) / `context.helpers.editor.*` | login-gated editor widgets for post and widget fields + login-only widget card actions and Add Widget bar |
| `system/helper/theme.js` | `resolvePageView(theme, viewsDir)`, `DEFAULT_PAGE_VIEW`, `pageViewExists` (`pages.themes` -> view name), `listPageViews(viewsDir)` (sorted names of the top-level `themes/view/<name>.ejs` files that pass the safe-name rule; backs `GET /themes`); `applyThemeController(view, locals, context)` + `buildThemeContext(req, res)` for `themes/controller/<view>.controller.js` (context includes `getWidget(category, options)` = `widgets` + `asLoginWidgets` using `res.locals.login`, plus `widgetActionHtml` / `widgetActionRows` / `widgetAddActionHtml(category, options)` with `login` already read from `res.locals.login`) | page template resolution + theme controller loading |
| `system/helper/request.js` | `wantsJsonData(req)` -> `true` when the web request has `?data=json` | JSON data mode for page routes + JSON 404/500 |
| `system/helper/jwt.js` | `signToken`, `verifyToken`, `getExpiresIn` | token payload/expiry |
| `system/helper/password.js` | `hashPassword`, `verifyPassword` (bcryptjs, 10 rounds) | password policy |
| `system/helper/format.js` | `formatDate`, `truncate` (used by views) | display formatting |
| `system/helper/storage.js` | File manager path rules (pure, no I/O): `UPLOAD_ROOT` (`public/upload`), `UPLOAD_URL_PREFIX` (`/upload`), `MAX_NAME_LENGTH` (100), `MAX_FOLDER_DEPTH` (5), `normalizeFolderPath(value)`, `trimName(value)`, `folderProblem(value)` / `nameProblem(value)` (reject empty segments, `.`/`..`, `\ / : * ? " < > \|`, control chars, leading/trailing space or dot, over-long names), `publicUrl(relativePath)` (`/upload/...`), `formatDateTime(date)` (`YYYY-MM-DD HH:mm:ss`) | file manager path/URL/format rules |
| `system/helper/file-signature.js` | `ALLOWED_EXTENSIONS` (`jpg`, `jpeg`, `png`, `pdf`, `docx`, `xlsx`), `MIME_BY_EXTENSION`, `splitExtension(name)` -> `{ base, extension }`, `isAllowedExtension`, `mimeForExtension`, `detectFileType(buffer, extension)` (magic bytes: `ff d8 ff` jpg, `89 50 4e 47` png, `%PDF-` pdf, `50 4b 03 04` docx/xlsx) | allowed upload types / magic-byte checks |
| `system/helper/asyncHandler.js` | Promise rejection -> `next(error)` | never change behavior lightly |
| `system/helper/httpError.js` | `HttpError(statusCode, message, errors)` | new status classes |
| `themes/controller/**` | Optional theme controllers (`home`, `pages`, `posts`, or `<custom-theme>`) exporting `async (locals, context) => object`; return value is merged into view locals. `context` exposes `req`, `res`, `params`, `query`, `db` (`db.query`), `label` (`label(name, fallback = '')`, auto-inserts missing rows with fallback or `name`; also `label.row`, `label.all`), `post` (`post(key, options)` -> one post; auto-inserts missing slug; `post.all(options)` -> array), `widgets` (`widgets(category, options)` -> array of active widget rows; auto-inserts one default widget for a missing non-empty category), `asLogin` (`asLogin(dataReturn)` -> replaces `post.content` with full-toolbar Quill widget markup and `post.title`/`h1..h6` with inline contenteditable widget markup when `dataReturn.login` is true, otherwise returns `dataReturn` unchanged; also global `asLogin(dataReturn)`), `asLoginWidgets` (`asLoginWidgets(widgets, { login, table })` -> same conversion for widget rows, metadata table `widgets`, plus the `action` property on every row; also global `asLoginWidgets`), `widgetActionHtml` (`widgetActionHtml(id)` -> login-only widget card markup; also global `widgetActionHtml`), `widgetActionRows` (`widgetActionRows(widgets, login)` -> stamps `action` on widget rows; also global `widgetActionRows`), `widgetAddActionHtml` (`widgetAddActionHtml(category, options)` -> login-only Add Widget bar markup, `''` for guests, `login` taken from `res.locals.login`; also global `widgetAddActionHtml(category, login)`), `models` (`label`, `page`, `post`, `user`, `widget`), `helpers` (`format`, `sanitize`, `slug`, `pagination`, `navigation`, `label`, `post`, `widgets`, `editor`). Runs before EJS render and `?data=json` on page routes | custom view variables / per-theme queries (user-editable, like `themes/view/**`) |
| `themes/view/**` | EJS pages + `partials/` (`head`, `navbar`, `footer`); `themes/view/pages.ejs` (global page template), `themes/view/posts.ejs` (global post template: list + detail); `themes/view/error/` (404, 500) | UI changes |
| `public/assets/style.css` | Styling for the public site (theme `:root` variables live here) | UI changes |
| `public/upload/` | File manager storage root, served at `/upload/<path>` by `express.static(public)`; `photo.jpg` is the tracked sample, the rest is user upload content (`/api/v1/files`). Runtime files are ignored by `.gitignore` (`public/upload/**` except `photo.jpg` and `clipboard/README.md`) | core maintainer only (keep `photo.jpg`) |
| `public/upload/clipboard/` | Runtime folder for images pasted into the Quill editor (UUID names written by `upload.controller.js`, served at `/upload/clipboard/<uuid>.<ext>`; runtime files ignored by `.gitignore`, folder + `README.md` kept). Contract documented in `public/upload/clipboard/README.md` | core maintainer only (keep folder + README) |
| `system/public/styles/quill-editor-custom.css` | Styles for the internal editor widget classes: Quill widget (`.editor-widget`, `.editor-shell`, `.editor-actions`, `.editor-status`, `.editor-output` + Snow overrides from `quill-editor.ejs`) and inline contenteditable widget (`.post-inline-widget`, `.post-inline-editor`, `.post-inline-status` from `contenteditable.ejs`). Linked by `system/view/admin/partials/cms-footer.ejs` after `quill.snow.css`; uses `var(--..., fallback)` from the theme `:root` | widget look (system asset) |
| `system/public/styles/drag-and-drop.css` | Styles for the widget grid drag & drop markup in `themes/view/pages.ejs` (Bootstrap-style markup: `.row.grid` container, `.col-*.grid-item` cards, `.mirrel9-drag-handle` badge): flex row overriding the theme `.grid { display: grid }`, item spacing (`padding-bottom: 24px`, Packery runs with `gutter: 0`), drag handle badge, login-only `.mirrel9-delete-handle` badge (danger pill + `aria-busy` state) and the login-only `.mirrel9-edit-button` (soft primary pill, `:hover`/`:active`/`:focus-visible` states; all three actions are rendered from `widgets[].action` stamped by `widgetActionHtml`, `''` for guests), `.packery-drop-placeholder` and dragging states; plus the login-only **Add Widget** action bar from `pagesWidgetsAction`: `.mirrel9-cms-widget-actions` flex row, `.mirrel9-btn-primary` primary pill button (`:not(:disabled):hover`/`:active`, `:focus-visible`, `:disabled` + `aria-busy="true"` busy state, full width below 576px) and the `[data-mirrel-widget-status]` muted status pill (`:empty` hidden); linked from `system/view/admin/partials/cms-footer.ejs` (login-only, via `res.locals.cmsFooter`; the file is still in `PUBLIC_SYSTEM_ASSETS`, see static assets note); uses `var(--..., fallback)` from the theme `:root` | widget drag & drop look (system asset) |
| `system/view/admin/partials/` | Internal system partials (do not edit): `quill-editor.ejs` (full-toolbar widget rendered by `asLogin` / `asLoginWidgets` for `content`), `contenteditable.ejs` (inline contenteditable widget rendered by `asLogin` / `asLoginWidgets` for `title` + `h1`..`h6`), `cms-footer.ejs` (login-only bundle: `<script src="/system/js/cms-editor.js?v=<n>" defer></script>`, `<link rel="stylesheet" href="/system/styles/drag-and-drop.css">`, `<script src="/env.js"></script>`, pinned Quill 2.0.3 CSS + JS CDN tags with SRI, widget CSS `<link href="/system/styles/quill-editor-custom.css">`; printed by `themes/view/posts.ejs`, `themes/view/pages.ejs` and `themes/view/home.ejs` with `<%- cmsFooter %>` - `res.locals.cmsFooter` is `''` for guests, and `themes/view/partials/head.ejs` no longer loads `cms-editor.js` / `drag-and-drop.css` / `/env.js`), `README.md` (folder explanation) | core maintainer only |
| `system/public/js/cms-editor.js` | Browser init for logged-in admin/editor CMS widgets (post and widget rows): initialises every `[data-mirrel-editor]` holder on the page (`content`, full `TOOLBAR_FULL`, id unique/random `quill-editor-<id>-<field>-<random>` via `system/view/admin/partials/quill-editor.ejs`, rendered by `asLogin` / `asLoginWidgets`) and every `[data-mirrel-contenteditable]` inline field (`title` + `h1`..`h6`, rendered by `system/view/admin/partials/contenteditable.ejs` inside a `[data-mirrel-contenteditable-widget]` wrapper). Initial Quill HTML comes from holder textContent; `mirrel-data-json` metadata `{ id, table, field }` (`readEditorMeta()`, `field` defaults to `content`). Per-widget Save/Reset buttons (`data-quill-action`, `data-quill-status`) with legacy `#quill-save`/`#quill-load`/`#quill-reset` fallback via `/api/v1/cms/:table/:id` (`PUT` body `{ field, content }`, response read from `payload.data[field]`); inline fields show status via `[data-inline-status]` in their wrapper; Ctrl+S/Cmd+S saves the active Quill or inline editor, no inline script; clipboard image paste: a capture-phase `paste` listener on `document` (editor root only) uploads image files and pasted HTML `data:`/`blob:` images through `POST /api/v1/uploads/clipboard` (multipart fields `image`, `tableName` (editor aliases `posts` -> `post`, `widgets` -> `widget`), `tableField` (editor field, `content` for Quill), `tableId` (record id) built from `mirrel-data-json`; no manual `Content-Type` header, `isUploadingClipboard` guard) and inserts the returned relative `/upload/clipboard/<uuid>.<ext>` URL as a Quill image embed (`cleanHtml()` keeps relative image URLs, strips `data:`); toolbar image button still prompts for an `http(s)://` URL; loaded by `system/view/admin/partials/cms-footer.ejs` (`defer`, `?v=<n>`; login-only - never in `themes/view/partials/head.ejs`) and MUST stays inside `system/public/js/`. Also handles the login-only "Add Widget" button of `themes/view/pages.ejs` via one delegated document click listener on `[data-mirrel-action="add-widget"]`: reads `data-mirrel-widget-category` (default `pagesWidgets`) and optional `data-mirrel-pages-id`, sends `POST /api/v1/widgets` with `{ category, pagesId? }` using the session cookie, shows progress/errors in `[data-mirrel-widget-status]`, and calls `window.location.reload()` after a successful insert. Also persists widget drag & drop order for `.row.grid[data-mirrel-widget-category]`: Packery + Draggabilly on `.grid-item`/`.mirrel9-drag-handle`; on `dragItemPositioned` it sends `{ category, items: [{ id, sorting }] }` to `PUT /api/v1/widgets/sorting` (updates `widget.sorting` WHERE `category = ?`), still publishing `window.mirrelWidgetOrder` + `mirrel:widget-order-change` and showing save status/errors in `[data-mirrel-widget-status]`. Also handles the login-only `.mirrel9-delete-handle` badge of `themes/view/pages.ejs` via one delegated document click listener: `window.confirm`, reads the widget id from the closest `.grid-item` (`data-mirrel-widget-id` or `data-id`), sends `DELETE /api/v1/widgets/:id` with the session cookie, shows progress/errors in `[data-mirrel-widget-status]`, marks the item/handle `aria-busy` while running and calls `window.location.reload()` on success | editor behaviour on the posts/pages views |
| `system/database/schema.sql` | DDL for `users_group`, `users`, `pages`, `post`, `label`, `widget`, `clipboard` (no `articles`) | schema changes |
| `system/database/setup.js` | `npm run db:setup` / `db:reset`: schema + demo users/pages/posts (`widget` stays empty) | seed changes |
| `install/**` | Self-contained installation wizard (see section 11) | installer work only |
| `.env` / `.env.example` | Runtime configuration | new env vars (document both) |
| `admin.spa/` | Empty placeholder file (`public/admin.spa/index.html`, 0 bytes); served by the static middleware, contains no app | ignore unless asked |

## 6. Request lifecycle

```
HTTP request
  -> server.js middleware (helmet, cors, json/urlencoded, static, res.locals)
  -> system/router/api or system/router/web
       -> express-validator rules (API only)
       -> validate middleware              (422 on failure)
       -> authenticate / optionalAuthenticate / authorize(...roles)   (401 / 403)
       -> (web) loadSessionUser -> requireSessionUser on protected pages (302 <CMS_URL>/login)
       -> (web GET /login) redirectToLogin -> 302 <CMS_URL>/login   (web POST /logout) destroySession -> 302 <CMS_URL>/logout
       -> (API POST /api/v1/auth/session) authenticate -> storeSessionUser -> req.session.user + cookie mirrel9.sid
       -> controller (wrapped in asyncHandler)
            -> helper (sanitize, slug, pagination, response)
            -> model -> db.query(sql, params) -> MySQL
       -> applyThemeController(view, locals, buildThemeContext(req, res))  (web render only)
       -> res.json(...) via response helper  OR  res.render(view, locals)
  -> (no match) notFoundHandler  -> JSON for /api*, EJS error/404 otherwise
  -> (any thrown error) errorHandler -> mapped status + JSON or error/500
```

`res.locals` injected globally in `server.js` for every EJS render:
`currentPath`, `year`, `appName`, `formatDate`, `truncate`, `plainText`, `pageHref`, `postHref`,
`apiUrl`, `cmsUrl`, `login` (Boolean: `true` when `req.session.user` exists, `false` for guests)
and `cmsFooter` (Quill/editor asset markup of `system/view/admin/partials/cms-footer.ejs` when
`login` is true, `''` for guests).
The web router adds `sessionUser` (`system/middleware/session.middleware.js`) and `navigation`
(`system/middleware/navigation.middleware.js`).
Views rely on these - never render a view outside the app without providing them.

---

## 7. Commands and environment

Prerequisite: **Node.js >= 22.12.0** (verified with v24.24.0; see section 2) and a running MySQL
instance for anything that touches the database.

Run every command from `server/`:

| Command | What it does |
| --- | --- |
| `npm install` | Install dependencies |
| `npm run dev` | Start with nodemon (auto-restart on file change) |
| `npm start` | Start with plain `node server.js` (no auto-restart) |
| `npm run db:setup` | Create database + tables + demo seed (`node system/database/setup.js`) |
| `npm run db:reset` | Same script as `db:setup`; it is **not** destructive - existing rows are kept |
| `npm test` | Placeholder, exits 1 - do not use as a quality gate |

Ignored/broken scripts: `npm run seed:dummy` and `npm run seed:leave` point to `scripts/seed-dummy-data.js`
and `scripts/seed-leave-request.js`, but the `scripts/` folder does not exist. Do not rely on them;
either implement the scripts or leave the scripts untouched and say so.

| Variable | Default | Used by |
| --- | --- | --- |
| `PORT` | `3000` | `server.js` |
| `NODE_ENV` | `development` | error stack exposure, `/install` availability |
| `DB_HOST` / `DB_PORT` | `127.0.0.1` / `3306` | `system/model/db.js`, `system/database/setup.js`, installer |
| `DB_USER` / `DB_PASSWORD` | `root` / empty | same as above |
| `DB_NAME` | `cms_mirrel9` | same as above |
| `DB_POOL_LIMIT` | `10` | `system/model/db.js` |
| `JWT_SECRET` | fallback string in `system/helper/jwt.js` | token signing - **must** be set outside dev |
| `JWT_EXPIRES_IN` | `7d` | token lifetime |
| `SESSION_SECRET` | fallback string in `server.js` | `express-session` signing - **must** be set outside dev |
| `SESSION_COOKIE_NAME` | `mirrel9.sid` | session cookie name (`system/middleware/session.middleware.js`) |
| `SESSION_COOKIE_SAMESITE` | `lax` | session cookie `SameSite` (`lax` \| `strict` \| `none`, read by `getSessionSameSite()`; invalid -> `lax`). `none` yields `SameSite=None; Secure` on HTTPS (`req.secure`) so login works inside a cross-site `<iframe>`; plain HTTP falls back to `SameSite=Lax` (see `getSessionCookieOptions(req)`) |
| `TRUST_PROXY` | unset | optional `app.set('trust proxy', ...)` value for a reverse proxy (`1` = one hop, `true`, `false`, or an Express trust-proxy string); needed so `req.secure` is `true` behind a TLS-terminating proxy and `SameSite=None; Secure` cookies are sent |
| `SESSION_EXPIRES_HOURS` | `168` | website login session lifetime in **hours** (168 h = 7 days, keep aligned with `JWT_EXPIRES_IN=7d`); used for `express-session` `cookie.maxAge` in `server.js` via `getSessionMaxAgeMs()` |
| `FRAME_ANCESTORS` | `*` (no `frame-ancestors` header) | which origins may embed the site in an `<iframe>` (`server.js`): `*`/empty = any origin including `file://`, space-separated origin list (e.g. `'self' http://localhost:4200 https://cms.example.com`) = `Content-Security-Policy: frame-ancestors <list>`, `none` = `frame-ancestors 'none'` |
| `CMS_URL` | `http://localhost:4200` | Angular CMS origin (`system/helper/cms.js getCmsUrl()`): target of the `GET /login`, `POST /logout` and `requireSessionUser` redirects; also mirrored to EJS as `res.locals.cmsUrl`. Set it to the CMS origin in production |
| `CORS_ORIGINS` | unset (origin `CMS_URL` + `http://127.0.0.1:4200`) | comma/space separated origins allowed to call the REST API with credentials (`Access-Control-Allow-Origin` reflected + `Access-Control-Allow-Credentials: true`) so `POST /api/v1/auth/session` can set the `mirrel9.sid` cookie; any other origin still gets `*` without credentials (`server.js` `cors()` delegate) |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | `admin@mirrel9.local` / `Admin#12345` | `system/database/setup.js` seed only |

Demo credentials from `npm run db:setup`: `admin@mirrel9.local / Admin#12345` and
`editor@mirrel9.local / Editor#12345`. If the database was created through `/install`, the admin
email/password are whatever the operator typed in step 2 (see `install/installed.lock`).

## 8. Data model

`schema.sql` is authoritative; `utf8mb4`, InnoDB, `created_at`/`updated_at` auto-managed.

### `users`

| Column | Type | Notes |
| --- | --- | --- |
| `id` | INT UNSIGNED AI | PK |
| `name` | VARCHAR(100) | required |
| `email` | VARCHAR(150) | unique (`uq_users_email`) |
| `password` | VARCHAR(255) | bcrypt hash, never returned by models |
| `role` | ENUM('admin','editor','user') | default `user` |
| `created_at`, `updated_at` | DATETIME | defaults/on update |

### `users_group`

Plain group/owner table mirrored from `mirrel9_db.sql`; nothing queries it yet.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | INT(11) AI | PK |
| `name` | VARCHAR(250) | required display name |
| `status` | INT(1) | `1` = active |
| `inputDate`, `updateDate` | DATETIME | timestamps |
| `inputBy`, `updateBy` | INT(11) | user id |

### `label`

UI text/key-value label table mirrored from `mirrel9_db.sql`; read through `system/model/label.model.js` + `system/helper/label.js` (exposed to theme controllers as `context.label(name, fallback)`). Calling `context.label(name, fallback)` auto-inserts a missing row with `content` = fallback (or `name` if fallback is empty); rows with blank `content` are filled with that default, existing content is never overwritten.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | INT(8) AI | PK |
| `name` | VARCHAR(50) | label key, e.g. `site_name` |
| `content` | TEXT | label value returned by `context.label(...)` |
| `href` | VARCHAR(250) | optional link, available via `context.label.row(...)` |

Notes:
* `dateStrings: true` in the pool means models return date strings like `2026-01-31 08:15:00`;
  `system/helper/format.js formatDate` converts them for views.
* The retired `articles` table is **gone** from schema and code. Everything that used to be an
  article is now a `post` attached to a `page`, and `/artikel*` URLs 301-redirect to `/post*`.
* Seeding is idempotent by presence: `seedUsers` skips when `users` has rows, `seedPages` skips when
  `pages` has rows, `seedPosts` skips when `post` has rows. Running `db:setup` on an existing
  database will **not** duplicate the demo accounts or demo content.
* `runSchema` creates the database named by `DB_NAME` itself and strips the `CREATE DATABASE` / `USE`
  statements from `schema.sql` before executing it, so the same file still works when imported
  manually and `DB_NAME=cms_mirrel9_test npm run db:setup` can build a throwaway database.
* `syncPagesSchema` runs right after `runSchema` and upgrades older databases: it adds
  `pages.slug`, `pages.href`, `pages.hrefTargetBlank` and the unique index on `pages.slug` when the
  column/index is missing (`CREATE TABLE IF NOT EXISTS` never alters an existing table).
* `syncPostSchema` runs after `syncPagesSchema` and adds `post.h6` (MEDIUMTEXT, after `h5`) when an
  older `post` table does not have it yet; the column is one of the inline editor fields
  (`title`, `h1`..`h6`, rendered by `contenteditable.ejs`).

### `pages`

WordPress-style page/menu tree. The live database was imported from `mirrel9_db.sql` (project
root); `system/database/schema.sql` now creates the same table for fresh installs. Column names use
camelCase, so every identifier is wrapped in backticks in SQL.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | INT(11) AI | PK |
| `pagesId` | INT(6) | parent page id, `0` = root |
| `ilock` | TINYINT(4) | `1` = locked: PUT/DELETE return 423, only `{"ilock": 0}` may unlock |
| `landingPage` | TINYINT(4) | `1` = landing/home page flag |
| `status` | INT(1) | `0` = Disable (404 publicly), `1` = Visible (public list, navigation, landing page, direct URL), `2` = Unlisted (excluded from lists/navigation/landing page but reachable by direct URL) |
| `post` | INT(6) | numeric slot used by the template layer, default `0` |
| `name` | VARCHAR(250) | required display name |
| `slug` | VARCHAR(250) | **UNIQUE** public URL (`/<slug>`), generated from `name` or body `slug`, `-2`, `-3`, ... on collision |
| `url` | VARCHAR(250) | legacy URL segments (`produk/unggulan`), generated from `name`; still served by `/p/<url>`, which 301-redirects to `/<slug>` |
| `themes` | VARCHAR(250) | template/theme name for the page; resolves `themes/view/<themes>.ejs` (`home` -> `themes/view/home.ejs`), empty/`default`/unknown -> `themes/view/pages.ejs` |
| `metadataDescription`, `metadataKeywords`, `metadataImage` | VARCHAR(250) | SEO meta; `metadataImage` has **no DB default**, the model always writes a value |
| `sorting` | INT(3) | menu order, default `999` |
| `href` | VARCHAR(250) | external/custom link |
| `hrefTargetBlank` | TINYINT(4) | open link in a new tab |
| `presence` | INT(1) | `1` = visible in navigation, `0` = hidden |
| `inputDate`, `updateDate` | DATETIME | `inputDate` defaults to now; **`updateDate` has no `ON UPDATE`**, the model sets it explicitly |
| `inputBy`, `updateBy` | INT(11) | user id from the token, never from the body |

Notes:
* `inputBy`/`updateBy`/`metadataImage` are `NOT NULL` without DB defaults, so an INSERT must send
  them (the model sends `''` for `metadataImage` and `req.user.id` for both user columns).
* `page.model.update()` is partial and whitelisted by `UPDATE_ALLOWED_FIELDS` (all insert columns
  plus `updateDate`); unknown body keys are dropped.
* `page.model.findBySlug(slug)` resolves the public page URL (`/<slug>`); `findByUrl(url)` is the
  legacy lookup behind `/p/<url>`; `findLandingPage()` returns the active/visible
  `landingPage = 1` row that `/` renders; `findNavigation()` returns the active/visible rows for
  the menu tree. `pages.slug` collation is `utf8mb4_general_ci`, so lookups are case insensitive.
* `COLUMNS` in `page.model.js` must mirror `system/database/schema.sql` completely (`presence`, `ilock`,
  dates, and user columns included). Every SELECT is built from it: dropping `presence` makes
  `assertPublicPage` reject every page (404 on `/<slug>`), and dropping `ilock` silently disables
  the 423 lock guards. `system/database/setup.js` (`syncPagesSchema`) adds `presence`/`ilock` to databases
  created from an older schema, so `npm run db:setup` repairs that drift.
* Tree guards live in the controller (`assertParentValid`): the parent must exist, a page cannot
  be its own parent, and a cycle is rejected (422). Deleting a page that still has children **or**
  still owns posts (`postModel.countByPage`) is refused (409).

### `post`

WordPress-style content/entry table (`mirrel9_db.sql`, mirrored in `system/database/schema.sql`). Same
camelCase convention, so every identifier is backticked in SQL.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | INT(11) AI | PK |
| `usersGroupId` | INT(11) | group/owner slot, default `0` |
| `pagesId` | INT(11) | page the post belongs to, `0` = none; must exist when > 0 (422) |
| `category` | VARCHAR(250) | free-text category, default `''` |
| `slug` | VARCHAR(250) | **UNIQUE**; generated from `slug` or `title`, `-2`, `-3`, ... on collision |
| `title` | VARCHAR(250) | required |
| `h1`-`h6` | MEDIUMTEXT | heading slots, **NOT NULL without default** -> model writes `''` |
| `img` | MEDIUMTEXT | image/teaser slot, **NOT NULL without default** -> model writes `''` |
| `publishedDate` | DATETIME | defaults to now; accepts ISO 8601 or `YYYY-MM-DD HH:MM:SS` |
| `content` | MEDIUMTEXT | body, HTML sanitized with `cleanHtml`, **NOT NULL without default** |
| `sorting` | SMALLINT(6) | order, default `999`, range `0-32767` |
| `status` | TINYINT(4) | `1` = published, `0` = draft (guests never see `0`) |
| `inputDate`, `updateDate` | DATETIME | `inputDate` defaults to now; **`updateDate` has no `ON UPDATE`**, the model sets it explicitly |
| `inputBy`, `updateBy` | INT(11) | user id from the token, never from the body |

Notes:
* `slug` is the only unique key (`UNIQUE KEY slug`); `post.model.slugExists()` +
  `resolveSlug()` run before INSERT/UPDATE so a duplicate never reaches MySQL.
* `post.model.update()` is partial and whitelisted by `UPDATE_ALLOWED_FIELDS` (all insert columns
  plus `updateDate`); unknown body keys are dropped.
* `h1`-`h6`, `img`, `content`, `inputBy`, `updateBy` are `NOT NULL` without DB defaults, so
  `postController.create` always sends a value for them.
* `post.model.findBySlug(slug, filters)` powers `/post/:slug`; `post.model.countByPage(pagesId)`
  backs the page DELETE guard (409).

### `widget`

Widget content table mirrored from `mirrel9_db.sql`. Initial data is intentionally empty (no
seed); read through `system/model/widget.model.js` + `system/helper/widget.js`, exposed to theme
controllers as `context.widgets(category, options)` -> array of active rows for that `category`.
A non-empty category with no rows auto-inserts one default widget (`title` = category, `h1` =
title, `status` = 1, `sorting` = 999) and returns it in the array.
`context.post(key, options)` returns one post row using `system/helper/post.js`; a missing slug is
auto-inserted with the URL-formatted slug (`sampel_post` -> `sampel-post`, `title`/`h1` = key,
`status` = 1, `pagesId` = 0).

| Column | Type | Notes |
| --- | --- | --- |
| `id` | INT(11) AI | PK |
| `pagesId` | INT(11) NULL | optional page owner (`pages.id`), `NULL` = global widget |
| `category` | VARCHAR(250) | free-text group, default `''` (e.g. `widgets`, `sidebar`, `footer`) |
| `title` | VARCHAR(250) | required |
| `h1`-`h5` | MEDIUMTEXT | heading slots, **NOT NULL without default** -> model writes `''` |
| `img` | MEDIUMTEXT | image/teaser slot, **NOT NULL without default** -> model writes `''` |
| `href` | VARCHAR(250) | link target, **NOT NULL without default** -> model writes `''` |
| `content` | MEDIUMTEXT | body, **NOT NULL without default** -> model writes `''` |
| `publishedDate` | DATETIME | defaults to now |
| `sorting` | SMALLINT(6) | order, default `999` |
| `status` | TINYINT(4) | `1` = active, `0` = inactive (`context.widgets` defaults to `1`) |
| `inputDate`, `updateDate` | DATETIME | `inputDate` defaults to now; the model sets `updateDate` explicitly |
| `inputBy`, `updateBy` | INT(11) | user id |

Notes:
* `context.widgets('widgets')` filters `category = 'widgets'` and `status = 1`, ordered
  `sorting ASC, id ASC`; empty category returns all active widgets. When a non-empty category has
  no rows, the helper calls `widgetModel.createIfMissing()` to insert one default row and returns
  the refreshed array. `options.pagesId` includes both page-specific rows and global rows
  (`pagesId IS NULL`); auto-inserted rows use `options.pagesId` (or `NULL`). DB errors return `[]`.
* `widget.model.findAll()` returns `{ rows, total }` for paginated listings; `findByCategory()` is
  the all-rows lookup used by the helper. Every SELECT joins `pages.slug AS pageSlug`.
* `widget` has no unique key besides `id`, so there is no `slugExists()` helper.

### `clipboard`

Log of every image pasted into the Quill post editor (`POST /api/v1/uploads/clipboard`).
DDL lives in `system/database/schema.sql` (also present in the root `mirrel9_db.sql` dump);
accessed through `system/model/clipboard.model.js` (`create`, `findById`).

| Column | Type | Notes |
| --- | --- | --- |
| `id` | INT(11) AI | PK |
| `publishedDate` | DATETIME | defaults to `CURRENT_TIMESTAMP` |
| `tableName` | VARCHAR(50) | owner table, `'post'` or `'widget'` for editor pastes (`posts`/`widgets` aliases normalized to `post`/`widget`) |
| `tableField` | VARCHAR(50) | owner column, always `'content'` (default `'content'`) |
| `tableId` | INT(11) | `post.id` or `widget.id` that owns the pasted image |
| `fileName` | VARCHAR(250) | stored clipboard image name `<uuid>.<ext>` (same as response `filename`), default `''` |
| `presence` | TINYINT(4) | defaults to `1` |
| `inputDate` | DATETIME | defaults to `CURRENT_TIMESTAMP` |
| `inputBy` | INT(11) | `req.user.id` of the uploader |
| `updateDate` | DATETIME | defaults to `CURRENT_TIMESTAMP` |
| `updateBy` | INT(11) | same as `inputBy` on insert |

Notes:
* The model only sends `tableName`, `tableField`, `tableId`, `fileName`, `inputBy`, `updateBy` on
  INSERT so the date columns and `presence` use their DB defaults.
* The physical file is stored separately in `public/upload/clipboard/<uuid>.<ext>` and its stored
  name (`<uuid>.<ext>`, never the client filename) is kept in `fileName`. See
  `public/upload/clipboard/README.md`.
* No cleanup/rotation yet: deleting a post (or removing an image from the editor) leaves the
  `clipboard` row and the file behind until removed manually.

---

## 9. REST API contract (`/api/v1`)

Auth header for protected routes: `Authorization: Bearer <token>`. `/widgets/*`, `/themes/*`,
`/cms/*` and `/uploads/*` also accept the website session cookie created by
`POST /api/v1/auth/session` via `authenticateSessionOrToken` (Bearer is checked first when
present).

| Method | Path | Access | Behavior / validation |
| --- | --- | --- | --- |
| GET | `/health` | public | App metadata + `database: 'up' \| 'down'`, `uptime`, `timestamp` |
| POST | `/auth/register` | public | `name` 3-100, valid `email` (unique -> 409), `password` >= 8. Role is forced to `user` |
| POST | `/auth/login` | public | Returns `{ token, tokenType: 'Bearer', expiresIn, user }`; 401 on bad credentials |
| GET | `/auth/me` | Bearer | Current profile (`req.user`) |
| POST | `/auth/logout` | Bearer | Stateless; informs the client to drop the token |
| POST | `/auth/session` | Bearer | Website session bridge: `storeSessionUser(req, req.user)` -> regenerated session + `req.session.user = { id, name, email, role, loginAt }` + `Set-Cookie mirrel9.sid`; returns `{ user, sessionId }` (8 chars). Called by the Angular CMS with `withCredentials: true` right after `POST /auth/login` |
| DELETE | `/auth/session` | cookie session (no token needed) | `destroySession(req, res)` -> clears the website session + `mirrel9.sid`; called by the CMS logout screen so the website is logged out too |
| GET | `/pages` | public / optional Bearer | `page` >= 1, `limit` 1-100 (default 10), `search` <= 100, `status` in `0\|1\|2\|all` (page only), `presence`/`landingPage` in `0\|1\|all`, `pagesId` >= 0 |
| GET | `/pages/:id` | public / optional Bearer | Numeric `id`; a Disable (0) or hidden page is 404 for guests (Unlisted stays reachable) |
| GET | `/pages/:id/posts` | public / optional Bearer | Posts of one page (`post.pagesId = :id`), forces `pagesId` from the path so query filters cannot widen it; `page`/`limit`/`search`/`status`; 404 when the page is disabled/hidden for guests (Unlisted is allowed) |
| GET | `/pages/:id/widgets` | public / optional Bearer | Widgets of one page (`widget.pagesId = :id`), forces `pagesId` from the path (exact match, so global `pagesId IS NULL` widgets are **not** included); `page`/`limit`/`search`/`status`/`category`; 404 when the page is disabled/hidden for guests (Unlisted is allowed); ordered `sorting ASC, id ASC` |
| POST | `/pages` | `admin`, `editor` | `name` required (<= 250); optional `slug`, `url`, `pagesId`, `themes`, `metadataDescription`, `metadataKeywords`, `metadataImage`, `sorting` 0-32767, `href`, `hrefTargetBlank`, `ilock`, `landingPage`, `status` 0\|1\|2 (`0` Disable, `1` Visible, `2` Unlisted), `presence`, `post` |
| PUT | `/pages/:id` | `admin`, `editor` | Partial update; empty body -> 400; locked -> 423 (except `{"ilock": 0}`); missing parent / self parent / cycle -> 422 |
| DELETE | `/pages/:id` | `admin`, `editor` | Soft delete: row kept, `presence = 0`, `slug = delete-<id>-<YYYYMMDDHHmmss>`; 404 missing, 423 locked, 409 while the page still has children **or** posts |
| GET | `/themes` | `admin`, `editor` (Bearer or session) | Names of the top-level `themes/view/<name>.ejs` templates for `pages.themes`, sorted, without `.ejs` (e.g. `["about","home","pages","posts"]`); subfolders (`partials/`, `error/`) and names failing `^[a-z0-9][a-z0-9_-]*$` (e.g. `posts copy.ejs`) are excluded; reads the folder on every request, no DB access |
| GET | `/posts` | public / optional Bearer | `page` >= 1, `limit` 1-100 (default 10), `search` <= 100, `status` in `0\|1\|all`, `pagesId` / `usersGroupId` >= 0, `category` <= 250 |
| GET | `/posts/:id` | public / optional Bearer | Numeric `id`; a `status = 0` post is 404 for guests |
| POST | `/posts` | `admin`, `editor` | `title` required (<= 250); optional `slug`, `category`, `pagesId`, `usersGroupId`, `h1`-`h6`, `img`, `content`, `publishedDate`, `sorting` 0-32767, `status` |
| PUT | `/posts/:id` | `admin`, `editor` | Partial update; empty body -> 400; missing `pagesId` -> 422; slug re-uniquified excluding itself |
| DELETE | `/posts/:id` | `admin`, `editor` | 404 when missing |
| POST | `/widgets` | `admin`, `editor` (Bearer or session) | `category` required (<= 250); optional `pagesId` (existing page or 0/null = global), `title`, `href`, `h1`-`h6`, `img`, `content`, `publishedDate`, `sorting` 0-32767, `status` 0/1; defaults `title` = `category`, `h1` = `title`, other text fields empty, `sorting` 999, `status` 1, `publishedDate` now; unknown `pagesId` -> 422 |
| GET | `/widgets/:id` | `admin`, `editor` (Bearer or session) | Numeric `id` (`idRule`); one widget row with `pageSlug` (`null` for global widgets); missing -> 404 `Widget not found` (used by the CMS widget detail screen `/widgets/:id`) |
| PUT | `/widgets/:id` | `admin`, `editor` (Bearer or session) | Partial update (only fields present in the body change); empty body -> 400; `category` (when sent) must be non-empty <= 250; unknown `pagesId` -> 422; optional `pagesId` (0 = global -> `NULL`), `title`, `href`, `h1`-`h6`, `img`, `content` (`cleanHtml`), `publishedDate`, `sorting`, `status`; missing id -> 404; also sets `updateBy`/`updateDate` |
| PUT | `/widgets/sorting` | `admin`, `editor` (Bearer or session) | Body `{ category, items: [{ id, sorting }] }`: `category` required, `items` non-empty, `id` >= 1 unique, `sorting` 0-32767; `UPDATE widget SET sorting = CASE id ... WHERE category = ? AND id IN (...)`, also sets `updateBy`/`updateDate`; returns `{ category, items, updated }` |
| DELETE | `/widgets/:id` | `admin`, `editor` (Bearer or session) | Numeric `id` (`idRule`); hard delete one `widget` row (used by the login-only `.mirrel9-delete-handle` in the `themes/view/pages.ejs` widget grid, `widgets[].action`); missing id -> 404 `Widget not found`; responds `200 { success: true, message: 'Widget deleted successfully', data: null }` |
| GET | `/cms` | `admin`, `editor` (Bearer or session) | Supported CMS content tables and aliases (`post/posts`, `widget/widgets`, `label/labels`) |
| GET | `/cms/:table/:id` | `admin`, `editor` (Bearer or session) | One record from a whitelisted CMS content table; unsupported table -> 422, missing id -> 404 |
| PUT | `/cms/:table/:id` | `admin`, `editor` (Bearer or session) | Body `{ content, field? }` (`content` required string, empty string allowed; `field` default `content`, must be whitelisted for the table, e.g. `post`: `content`, `title`, `h1`..`h6` -> else 422); only that column is updated, sanitized with `cleanHtml()`; `post`/`widget` also update `updateBy`/`updateDate` |
| POST | `/uploads/clipboard` | `admin`, `editor` (Bearer or session) | `multipart/form-data`: one file in field `image` (<= 5 MB; PNG/JPEG/GIF/WebP verified by magic bytes) + text fields `tableName` (`post`/`posts`, required), `tableField` (optional, only `content`), `tableId` (existing `post.id`, required); stores `<uuid>.<ext>` in `public/upload/clipboard/`, inserts a `clipboard` row (`tableName='post'`, `tableField='content'`, `tableId=post.id`, `fileName='<uuid>.<ext>'`, `presence=1`, `inputBy`/`updateBy=req.user.id`, timestamps by DB default) and returns `201` with `{ id, url: '/upload/clipboard/<uuid>.<ext>', filename, mime, size }` (`id` = clipboard row id); `400` wrong field/MIME/fake image, `413` oversize, `422` invalid/missing `tableName`/`tableField`/`tableId` or unknown post |
| GET | `/files/folders` | `admin`, `editor` (Bearer or session) | Every folder under `public/upload` (recursive, root excluded, dot folders/symlinks skipped): `data: [{ name, path }]` sorted by `path` |
| GET | `/files` | `admin`, `editor` (Bearer or session) | Files of one folder; query `folder` (optional, relative, `''` = root): `data: [{ name, path, folder, extension, mime, size, modified, url }]`, `meta: { folder, total }`; unknown/non-folder -> 404 |
| POST | `/files` | `admin`, `editor` (Bearer or session) | `multipart/form-data`: `files` (1..10 files, <= 10 MB each, `jpg/jpeg/png/pdf/docx/xlsx`, magic bytes verified) + text part `folder` (optional); collisions auto-suffixed (`banner-2.jpg`), `201` with the stored entries; `400`/`413`/`422` on bad content/size/type |
| POST | `/files/folders` | `admin`, `editor` (Bearer or session) | Body `{ folder?, name }`; `201` `{ name, path }`, `409` exists, `404` missing parent, `422` invalid name / deeper than 5 levels |
| PUT | `/files` | `admin`, `editor` (Bearer or session) | Body `{ folder?, name, newName }`; rename inside the folder, new extension must stay in the allowlist, `409` target exists, `400` unchanged name; `200` with the renamed entry |
| DELETE | `/files` | `admin`, `editor` (Bearer or session) | Body `{ folder?, names[] }` (1..50); hard delete, `200` `{ deleted, missing }`, `404` when nothing matched; `clipboard` folder also purges the matching `clipboard` rows |

Semantics worth remembering:

* List visibility: guests are always forced to `status = 1` (page: `status = 1 AND presence = 1`).
  Authenticated callers may pass `?status=0`, `?status=1`, or `?status=all` (default for them
  is `all`); pages also accept `?status=2` for Unlisted.
* Limits: body parsers are capped at `1mb`; `limit` is capped at 100 in the API and 24 in views.

Page endpoints (`/pages`, table `pages`):

* `pages.status` is a 3-state column: `0 = Disable` (404 publicly), `1 = Visible` (public list,
  navigation, landing page, direct URL), `2 = Unlisted` (kept out of the public list, navigation,
  and landing page, but still reachable by direct URL: `/<slug>`, `GET /pages/:id`,
  `GET /pages/:id/posts`, `GET /pages/:id/widgets`).
* Guests are forced to `status = 1 AND presence = 1` in the list (query filters cannot widen it);
  a Disable (0) or hidden page is 404 for them, while Unlisted (2) is reachable by direct URL only.
  Authenticated callers see every page by default, and `?status=all` / `?presence=all` /
  `?landingPage=all` mean "no filter". That default includes soft-deleted rows (`presence = 0`), so
  CMS lists that hide deleted pages must send `?presence=1`.
* Filters: `pagesId` (children of one page), `status` (`0|1|2|all`), `presence`, `landingPage`
  (`0|1|all`), `search` (matches `name`, `slug`, or `url`), plus `page`/`limit`. Rows are ordered by
  `sorting ASC, id ASC`.
* Every row of `GET /pages` also carries `postsCount` (`post.pagesId = pages.id`) and `widgetsCount`
  (`widget.pagesId = pages.id`; global widgets with `pagesId IS NULL` are never counted). The model
  adds them as correlated subqueries in `page.model.findAll` (`COUNT_FIELDS`) and casts both to
  `Number`, so the JSON holds plain numbers. Only the list includes them: `GET /pages/:id`, `POST`
  and `PUT` still return the bare `pages` columns. The `widget` table has no index on `pagesId`, so
  the widget count scans that (small) table once per row.
* `slug` is the page's single-segment public URL (`/<slug>`). It comes from body `slug` or, when
  absent, from `name`: slugified and made unique with `-2`, `-3`, ... (`pages.slug` has a UNIQUE
  index, so duplicate values never reach MySQL). On PUT, omitting `slug` keeps the stored slug
  untouched.
* `url` comes from body `url` or, when absent, from `name`: every `/`-separated segment is
  slugified and the result is made unique with `-2`, `-3`, ... (`tentang-kami`,
  `tentang-kami-2`, `produk/unggulan`). It is legacy: `/p/<url>` 301-redirects to `/<slug>`.
  On PUT, omitting `url` keeps the stored URL untouched.
* `inputBy`/`updateBy` come from the token; `updateDate` is refreshed on every successful PUT.
* `ilock = 1` protects the row: PUT returns 423 unless the request only sends `{"ilock": 0}`
  (unlock), DELETE always returns 423 while locked. This also applies to a status-only PUT
  (`{"status": 0|1|2}`) used by the CMS status toggle.
* DELETE is a **soft delete** (`pageModel.remove`): the row stays in the table, `presence` is set to
  `0` and `slug` is renamed to `delete-<id>-<YYYYMMDDHHmmss>` (server local time, 14 digits, no `:`
  because the slug validation pattern only allows letters, digits, spaces, `-`, `_`), `updateDate` is
  refreshed. Effects: the page is 404/publicly unreachable (`/<slug>`, public list, navigation,
  `GET /pages/:id` as guest) while the row with its content and posts stays in the database; the
  original slug is released so a new page may reuse it; the renamed slug is never publicly reachable
  because `presence = 0`. Because an authenticated `GET /pages` still returns the row by default, CMS
  lists that hide deleted pages send `?presence=1` (the Angular CMS does this for the table and both
  parent lists). A deleted row can be restored with `PUT /pages/:id { "presence": 1 }` (plus a fresh
  `slug`); there is no hard-delete/purge endpoint.
* DELETE returns 409 (and changes nothing) while other pages still point at it through `pagesId`
  **or** while `post.pagesId` still points at it (`postModel.countByPage`).

Theme endpoints (`/themes`, `pages.themes` template list):

* `GET /api/v1/themes` lists the template names accepted by `pages.themes`: every top-level
  `themes/view/<name>.ejs` file, without the extension, sorted alphabetically. Subfolders
  (`partials/`, `error/`) and files whose name fails the safe-name rule
  (`^[a-z0-9][a-z0-9_-]*$`, e.g. `posts copy.ejs`) are skipped, so the list matches what
  `resolvePageView`/`pageViewExists` accept (`system/helper/theme.js` -> `listPageViews`).
  The folder is read on every request (no cache), so a new or deleted `.ejs` shows up without a
  restart. Protected by `authenticateSessionOrToken` + `authorize('admin','editor')`; it does not
  touch the database. An empty `pages.themes` still means the default `themes/view/pages.ejs`.

Post endpoints (`/posts`, table `post`):

* Guests are forced to `status = 1`; a `status = 0` post is 404 for them. Authenticated callers see
  every post by default, and `?status=all` means "no filter".
* Filters: `pagesId`, `usersGroupId`, `category` (exact match), `search` (matches `title` or
  `slug`), plus `page`/`limit`. Rows are ordered by `sorting ASC, publishedDate DESC, id DESC`.
* `slug` comes from body `slug` or, when absent, from `title`: slugified and made unique with `-2`,
  `-3`, ... On PUT, omitting `slug` keeps the stored slug untouched.
* `pagesId > 0` must reference an existing page (`pageModel.findById`) or the request fails with
  422; `0` means "not attached to a page".
* `content` is sanitized with `cleanHtml`; `h1`-`h6` and `img` (mediumtext) are cleaned with
  `cleanText` and default to `''`.
* `publishedDate` accepts ISO 8601 or `YYYY-MM-DD HH:MM:SS` and is normalized to MySQL DATETIME
  (`dateStrings: true` keeps responses stable); it defaults to "now" on create.
* `inputBy`/`updateBy` come from the token; `updateDate` is refreshed on every successful PUT.

Widget endpoints (`/widgets` + `/pages/:id/widgets`, table `widget`):

* `widget.router.js` holds `POST /`, `GET /:id`, `PUT /sorting`, `PUT /:id`, and `DELETE /:id` (all
  `authenticateSessionOrToken` + `authorize('admin','editor')`); there is no `GET /widgets` list.
  The read path used by the CMS list is
  `GET /pages/:id/widgets` (`page.controller.widgets` -> `widgetModel.findAll({ pagesId: existing.id,
  ... })`), mirroring `/pages/:id/posts`: the relation comes from the path, so `?pagesId=` cannot
  widen it and global widgets (`widget.pagesId IS NULL`) never appear in that list.
* `GET /widgets/:id` (`widgetController.detail`) returns one row (with `pageSlug`) or 404
  `Widget not found`; `PUT /widgets/:id` (`widgetController.update`) is a partial update:
  `collectUpdates()` maps only the fields present in the body (`category` must be non-empty,
  `pagesId` 0 becomes `NULL` after checking the page exists, `publishedDate` ignores an empty
  string, `content` goes through `cleanHtml`, `h1`-`h6`/`img` through `cleanText`), an empty body
  -> 400, then `updateBy`/`updateDate` are set. `PUT /sorting` stays declared before `PUT /:id`
  so `sorting` is not validated as an id. These two routes exist for the CMS widget detail screen
  (`/widgets/:id`).
* `DELETE /widgets/:id` (`widgetController.remove`) is a hard delete (`widgetModel.remove` ->
  `DELETE FROM widget WHERE id = ?`): 404 `Widget not found` when missing, otherwise
  `200 { success: true, message: 'Widget deleted successfully', data: null }`. It backs the
  login-only `.mirrel9-delete-handle` badge in `themes/view/pages.ejs` (`widgets[].action`
  stamped by the system helper `widgetActionRows`/`widgetActionHtml` in `system/helper/editor.js`
  via `context.getWidget(...)`, `''` for guests; click handled by `cms-editor.js`).
* Guests are forced to `status = 1`; authenticated callers see every widget of the page by default
  and `?status=all` means "no filter". Other filters: `category` (exact match), `search` (matches
  `title` or `category`), plus `page`/`limit`. Rows are ordered `sorting ASC, id ASC` and every row
  carries `pageSlug` (`pages.slug`, `null` for global widgets).
* `widget.status` is `1` = active (what `context.widgets()` returns by default), `0` = inactive.
* `formatDateTime()` in `widget.controller.js` builds the MySQL DATETIME from local date/time
  components (same as `post.controller.js`) instead of `toISOString()`, so the wall-clock
  `publishedDate` sent by the CMS is stored without a UTC shift on both `POST /widgets` and
  `PUT /widgets/:id`.

CMS editor endpoints (`/cms`, generic content update):

* Whitelisted tables only: `post` (alias `posts`), `widget` (`widgets`), `label` (`labels`); unknown
  table -> 422. `GET /cms/:table/:id` returns the row (`SELECT *`), missing -> 404. `GET /cms` lists
  the tables with their editable `fields`.
* `PUT /cms/:table/:id` requires body `{ "content": "...", "field"?: "..." }` (`content` is a string,
  empty string allowed; `field` defaults to `content` and must be allowed for the table: `post` and
  `widget` accept `content`, `title`, `h1`..`h6`; `label` only `content`; otherwise 422). Only that
  column is updated after `cleanHtml()`. `post`/`widget` rows also set `updateBy = req.user.id`
  and `updateDate = NOW()`; `label` has no audit columns.
* Auth uses `authenticateSessionOrToken`: if an `Authorization: Bearer` header exists it follows the
  normal JWT path; otherwise it reads `req.session.user` (from the website session bridge
  `POST /api/v1/auth/session`), re-loads the user from
  the database, then `authorize('admin','editor')` enforces the role. This powers the Quill editor
  buttons in `themes/view/posts.ejs` (`[data-mirrel-editor][mirrel-data-json]` -> `/api/v1/cms/posts/:id`).

Upload endpoint (`/uploads`, clipboard images for the Quill editor):

* `POST /api/v1/uploads/clipboard` is the only upload route. It uses the same
  `authenticateSessionOrToken` + `authorize('admin','editor')` gate as `/cms/*` (website session
  cookie from `POST /api/v1/auth/session` or Bearer JWT), so the browser editor works without
  putting a JWT in the page.
* Request is `multipart/form-data` with exactly one file in the field `image` (max 5 MB) plus the
  text fields `tableName` (required: `post`/`posts` normalized to `post`, or `widget`/`widgets`
  normalized to `widget`), `tableField` (optional, default `content`, only `content` accepted) and
  `tableId` (required: `post.id` / `widget.id` of an existing record). Multer parses the text fields and the file first
  (`system/middleware/upload.middleware.js`, `memoryStorage`, MIME filter
  `image/png|jpeg|gif|webp`); `clipboardRules` (`system/validation/upload.validation.js`) +
  `validate` then return `422` for missing/invalid `tableName`/`tableField`/`tableId`, and the
  controller returns `422` (`Post/Widget (tableId) not found`) when the owner row does not exist.
  `upload.controller.js` re-checks the real file signature (magic bytes) before writing anything.
* Nothing is written for `422`/`400`: the post check and magic-byte check run before the file is
  stored.
* The stored filename is `<crypto.randomUUID()>.<ext>` where the extension comes from the detected
  signature (`png`, `jpg`, `gif`, `webp`) - client filenames/extensions are ignored. Files are
  written to `public/upload/clipboard/`, served by the existing `express.static(public)` at
  `/upload/clipboard/<uuid>.<ext>`.
* After the file is written, `clipboardModel.create()` (`system/model/clipboard.model.js`) inserts
  one row into `clipboard`: `tableName='post'`, `tableField='content'`, `tableId=post.id`,
  `fileName=<uuid>.<ext>` (the stored file name), `presence=1`, `inputBy`/`updateBy=req.user.id`,
  `publishedDate`/`inputDate`/`updateDate` from
  DB defaults (`CURRENT_TIMESTAMP`). If the INSERT fails the controller unlinks the stored file and
  rethrows, so a failed upload leaves neither file nor row.
* Success: `201` with the standard envelope and `data: { id, url, filename, mime, size }`, where
  `id` is the new `clipboard` row id and `url` is the relative path
  `/upload/clipboard/<uuid>.<ext>`. `cleanHtml()` keeps relative image `src` values (only
  `data:`/`javascript:` schemes are dropped), so saved `post.content` keeps the image.
* Errors: `400` (no file, wrong field, disallowed MIME, bytes not a valid image), `401` (no auth),
  `403` (role other than `admin`/`editor`), `413` (larger than 5 MB), `422` (`tableName`/
  `tableField`/`tableId` missing or invalid, or post not found).
* The browser side lives in `system/public/js/cms-editor.js`: image files pasted into Quill are
  intercepted with a capture-phase `paste` listener and uploaded; pasted HTML with `data:`/`blob:`
  images is uploaded after Quill pastes it. `uploadClipboardImage()` appends `tableName` (`post`),
  `tableField` (`content`) and `tableId` (`post.id`) from the editor `mirrel-data-json` metadata.
  Contract details: `public/upload/clipboard/README.md`.

File manager endpoints (`/files`, stored under `server/public/upload`):

* The filesystem is the source of truth: there is no file/upload table, the folder tree and the
  file lists are read from `public/upload` and every write (upload, rename, delete) touches the real
  file. Served by the existing `express.static(public)` at `/upload/<path>`.
* Auth: `authenticateSessionOrToken` + `authorize('admin','editor')` on the whole router (no login
  `401`, role `user` `403`). `folder` is always optional and relative to the storage root
  (`''`/omitted = `public/upload` root), e.g. `folder=images` is `public/upload/images`.
* `GET /api/v1/files/folders` -> `data: [{ name, path }]` for every folder below the root
  (recursive, root itself excluded, dot folders and symlinks skipped), sorted by `path`.
* `GET /api/v1/files?folder=images` -> `data: [{ name, path, folder, extension, mime, size,
  modified, url }]` (files only, dot files and symlinks skipped, sorted by `name`), `meta: { folder,
  total }`. `modified` is `YYYY-MM-DD HH:mm:ss` (server local time) and `url` is the relative
  `/upload/<path>` URL. Unknown/non-folder `folder` -> `404`.
* `POST /api/v1/files` (multipart): `files` (1..10 files, max 10 MB each, extension filter
  `jpg/jpeg/png/pdf/docx/xlsx`) + text part `folder`. `uploadFiles`
  (`system/middleware/upload.middleware.js`) runs first, then `uploadRules` + `validate`. The
  controller checks every file's magic bytes (`system/helper/file-signature.js`) **before** writing
  anything (`400` when the content does not match the extension); stored names come from
  `path.basename()` of the client name and collisions are auto-suffixed (`banner-2.jpg`); when a
  write fails the files already written in that request are removed again. `201` with `data` =
  the stored entries.
* `POST /api/v1/files/folders` body `{ folder?, name }` -> `201` `{ name, path }`; `409` when the
  folder exists, `404` when the parent folder is missing, `422` for an invalid name.
* `PUT /api/v1/files` body `{ folder?, name, newName }` -> `200` with the renamed entry; the new
  name must keep an allowed extension (`422` otherwise), an existing target is `409`, an unchanged
  name is `400` (case-only renames are allowed).
* `DELETE /api/v1/files` body `{ folder?, names[] }` (1..50) -> `200` `{ deleted, missing }`;
  `404` when nothing could be deleted. Deletion is permanent (`fs.unlink`); deleting from the
  `clipboard` folder also drops the matching `clipboard` rows (`clipboardModel.removeByFileNames`).
* Path safety: `folderProblem()`/`nameProblem()` (`system/helper/storage.js`) reject empty segments,
  `.`/`..`, `\ / : * ? " < > |`, control characters, leading/trailing space or dot, names longer
  than 100 characters and folders deeper than 5 levels; the controller then resolves the path with
  `path.resolve()` inside the storage root (containment check) and refuses symlinks (`422`/`404`).
* Errors: `400` (bad JSON, missing part, content/extension mismatch, unchanged name), `401`, `403`,
  `404` (folder/file missing), `409` (name taken), `413` (file over 10 MB), `422` (validation).

Success envelope:

```json
{ "success": true, "message": "Post list", "data": [], "meta": { "page": 1, "limit": 10, "total": 0, "totalPages": 0, "hasPrevPage": false, "hasNextPage": false } }
```

Error envelope (`message` = the validation envelope, `errors[]` = one entry per invalid field):

```json
{ "success": false, "message": "The submitted data is invalid", "errors": [{ "field": "title", "location": "body", "message": "Post title is required" }] }
```

Status codes actually produced: `200`, `201` (create/register/upload), `400`, `401`, `403`, `404`,
`409`, `413` (oversized upload), `422`, `423` (locked page), `500`, `503` (database unreachable).
JSON 404s are returned when
`req.path` starts with `/api`; other unknown paths render `themes/view/error/404.ejs`.

Smoke-test examples (Windows PowerShell / curl):

```bash
curl http://localhost:3000/api/v1/health
curl -X POST http://localhost:3000/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"admin@mirrel9.local\",\"password\":\"Admin#12345\"}"
curl "http://localhost:3000/api/v1/pages?status=all&limit=20" -H "Authorization: Bearer <TOKEN>"
curl "http://localhost:3000/api/v1/pages/1/posts?limit=20"
curl -X POST http://localhost:3000/api/v1/pages \
  -H "Content-Type: application/json" -H "Authorization: Bearer <TOKEN>" \
  -d "{\"name\":\"Tentang Kami\",\"metadataDescription\":\"Profil perusahaan\"}"
curl "http://localhost:3000/api/v1/posts?status=all&category=berita&limit=20" -H "Authorization: Bearer <TOKEN>"
curl -X POST http://localhost:3000/api/v1/posts \
  -H "Content-Type: application/json" -H "Authorization: Bearer <TOKEN>" \
  -d "{\"title\":\"Rilis Versi 9\",\"category\":\"berita\",\"pagesId\":1,\"content\":\"<p>Isi post</p>\"}"
curl -X POST http://localhost:3000/api/v1/uploads/clipboard \
  -H "Authorization: Bearer <TOKEN>" -F "image=@C:\path\to\image.png;type=image/png" \
  -F "tableName=post" -F "tableField=content" -F "tableId=9"
```

The Indonesian values in those payloads (`Tentang Kami` = "About Us", `Profil perusahaan` = "Company
profile", `berita` = "news", `Rilis Versi 9` = "Version 9 Release", `Isi post` = "Post body") mirror
the demo rows created by `npm run db:setup`, so the commands work against the seeded database.
The seeded pages `berita` and `tentang-kami` are the ones used by the PowerShell smoke test in
section 11.

---

## 10. Website (EJS) contract

| Method | URL | View | Controller | Locals |
| --- | --- | --- | --- | --- |
| GET | `/` | `themes/view/<pages.themes>.ejs` (default `themes/view/pages.ejs`; fallback `themes/view/home.ejs`; `?data=json` -> JSON) | `system/controller/web/web.controller.js` (`landing`) -> `renderPage` | `title`, `page` (`landingPage = 1`), `theme`, `databaseError` (`null`), `navigation` (menu tree), `posts` (posts of that page), `breadcrumb`, `children`, `pagination`; fallback: `title`, `databaseError`, `navigation`, `posts` (3 latest) |
| GET | `/:pageSlug` | `themes/view/<pages.themes>.ejs` (default `themes/view/pages.ejs`; `?data=json` -> JSON) | `system/controller/web/web.controller.js` (`pageDetail`) | `title`, `page` (`pages.slug`), `theme`, `databaseError` (`null`), `navigation` (menu tree), `posts` (posts of that page), `breadcrumb`, `children`, `pagination` |
| GET | `/:pageSlug/:postSlug` | `themes/view/posts.ejs` (`?data=json` -> JSON) | `system/controller/web/web.controller.js` (`postDetailByPage`) | one shape via `postViewLocals` (note below): `title`, `navigation`, `post` (published, `pagesId` must match the page), `page`, `related`, `posts` (`[]`), `search`/`category` (`''`), `pagination` (`null`), `login` (Boolean) |
| GET | `/post` | `themes/view/posts.ejs` (`?data=json` -> JSON) | `system/controller/web/web.controller.js` (`postList`) | same shape: `title`, `navigation`, `posts`, `search`, `category`, `pagination` (meta), `post` (`null`), `page` (`null`), `related` (`[]`) |
| GET | `/post/:slug` | `themes/view/posts.ejs` (`?data=json` -> JSON) | same (`postDetail`) | same shape: `title`, `navigation`, `post` (published only), `page` (parent page or `null`), `related`, `posts` (`[]`), `search`/`category` (`''`), `pagination` (`null`) |
| GET | `/p/<url>` | - | `system/controller/web/web.controller.js` (`legacy`) | 301 to `pageHref(page)` (`/<slug>`); 404 when nothing matches |
| GET | `/artikel`, `/artikel/:slug` | - | inline `res.redirect(301)` in `system/router/web/index.js` | legacy article URLs -> `/post`, `/post/:slug` |
| GET | `/login` | - | `system/controller/web/auth.controller.js` (`redirectToLogin`) | `302` to `<CMS_URL>/login` (`getCmsLoginUrl()`); no EJS form, the CMS Angular screen handles the credentials |
| POST | `/logout` | - | same (`logout`) | `destroySession(req, res)` (`req.session.destroy()` + `clearCookie`) then `302` to `<CMS_URL>/logout`, which also drops the CMS JWT |
| any | 404 | `themes/view/error/404.ejs` | `notFoundHandler` | `title`, `url` |
| any | 500 | `themes/view/error/500.ejs` | `errorHandler` | `title`, `url`, `statusCode`, `message`, `stack` (dev only) |

View rules:

* **One locals shape for `themes/view/posts.ejs`**: the three routes (`/post`, `/post/:slug`,
  `/:pageSlug/:postSlug`) all render through `postViewLocals(req, res, data)` in
  `system/controller/web/web.controller.js` (and each handler returns that same locals object
  as JSON when `?data=json`), which always sends `title`, `navigation`, `post`
  (`null` in list mode), `posts` (`[]` in detail mode), `page` (parent page or `null`),
  `related` (`[]` in list mode), `search`, `category`, `pagination` (`null` in detail mode) and
  `login` (`Boolean(res.locals.login)`, so theme controllers can destructure it directly), then
  applies `themes/controller/posts.controller.js` via `applyThemeController`.
  The template reads those keys directly (`post`, `posts`, `page`, `related`, `search`,
  `category`, `pagination`, `login`) — do not re-add `typeof` guards or alias copies such as
  `postDetail`/`postList`; extend `postViewLocals` instead.
* Global locals come from `server.js`: `currentPath`, `year`, `appName`, `formatDate`,
  `truncate`, `plainText`, `pageHref`, `postHref`, `apiUrl`, `cmsUrl` (`getCmsUrl()`),
  `login` (Boolean, true when `req.session.user` exists) and `cmsFooter` (editor asset markup of
  `system/view/admin/partials/cms-footer.ejs` when `login` is true, `''` for guests).
  `navbar.ejs` reads `currentPath`;
  `footer.ejs` reads `year`; the post card markup is written **inline** in `pages.ejs`,
  `posts.ejs` and `home.ejs` (no `post-card` partial) and needs `formatDate`, `truncate`,
  `plainText`, and `postHref` (canonical `/<pageSlug>/<postSlug>` link).
* `system/middleware/navigation.middleware.js` runs before every web route, loads the `pages` menu once
  per request and exposes `res.locals.navigation` (`system/helper/navigation.js buildNavigation`) plus the
  flat rows in `res.locals.navigationRows`. `getNavigationRows(res)` hands those rows to a
  controller, so a page request never queries `pages` twice; a DB failure logs a warning and
  renders an empty menu instead of breaking the page.
* Include paths are **relative to the file doing the include**:
  * `themes/view/home.ejs`, `themes/view/pages.ejs`, `themes/view/posts.ejs` -> `include('partials/head')`
  * `themes/view/error/*.ejs` -> `include('../partials/head')`
* Page views are resolved from `pages.themes` by `system/helper/theme.js`
  (`resolvePageView(theme, viewsDir)`): `home` -> `themes/view/home.ejs`, any other safe name ->
  `themes/view/<name>.ejs`, empty/`default` or a name without a file -> `themes/view/pages.ejs` (default page
  template). Names are trimmed/lowercased and limited to `[a-z0-9_-]`, so a theme can never point
  outside `themes/view/`; unknown themes log a one-time warning and fall back to `pages`.
* **Theme controllers** live in `themes/controller/<view>.controller.js` (user-editable) and are
  applied by `applyThemeController(view, locals, buildThemeContext(req, res))` from
  `system/helper/theme.js` before rendering `home.ejs`, `pages.ejs` (including the home fallback)
  and `posts.ejs`, and before `?data=json` responds on page routes. A controller exports
  `async (locals, context) => object`; the returned object is merged over the system locals
  (`{ ...locals, ...extra }`), so it can add or override keys. `context` exposes `req`, `res`,
  `params`, `query`, `db` (`mysql2` pool: `db.query(sql, params)`), `label` (`label(name,
  fallback = '')` -> `content`, auto-inserts missing rows with fallback or `name`; `label.row(name)`,
  `label.all()`), `models` (`label`, `page`, `post`, `user`) and `helpers` (`format`, `sanitize`,
  `slug`, `pagination`, `navigation`, `label`). A missing
  controller file is fine (locals unchanged); in non-production the module is re-required per
  request so edits apply without a restart. A non-function export logs one warning and is
  ignored; runtime/syntax errors propagate to `errorHandler` (500). Never put SQL in the EJS
  view - add a theme controller and return the result instead.
* `webController.renderPage` builds **one** locals object with every DB value and both the EJS
  template and the JSON response read from it: `title`, `page`, `theme`, `databaseError`,
  `navigation`, `posts`, `breadcrumb`, `children`, `pagination`. Do not fetch page/nav data again
  inside a view or system controller: reuse that object (`res.locals.navigationRows` is the only
  cache). Variables added by a theme controller are the intentional exception.
* `?data=json` (checked by `system/helper/request.js wantsJsonData`) switches `/` and `/:pageSlug` to
  data mode: `webController.renderPage` returns `res.json(viewLocals)` - the same object the view
  receives after the theme controller merge (system keys `title`, `page`, `theme`, `databaseError`,
  `navigation`, `posts`, `breadcrumb`, `children`, `pagination` plus theme controller extras) -
  instead of rendering EJS. Page pagination still applies
  (`?data=json&page=2`), and `error.middleware.js` answers 404/500 with JSON for those requests.
* Shared partials are deliberately **only three**: `partials/head.ejs` (meta + `/assets/style.css`),
  `partials/navbar.ejs` (brand, `navigation` menu, Post/API Health links) and
  `partials/footer.ejs`. The menu tree is flattened inside `navbar.ejs`
  (`flattenNav` -> `nav-level-N` links), so there is no recursive `nav-items` partial.
  Everything else (post card, breadcrumb, sub-page list, pagination) is written inline in the
  view that needs it; do not add a new partial for one-off markup.
* Public pages must stay usable when MySQL is down: the home controller catches DB errors and
  renders with `databaseError` instead of throwing.
* Public lookups: pages by `slug` (`pageModel.findBySlug`, with `findByUrl` as the legacy
  fallback), posts by `:slug` (`postModel.findBySlug`); `/:pageSlug/:postSlug` passes
  `{ pagesId }` so a post of another page is 404. Guests never see `status = 0` posts or Disable (0)
  / hidden pages; Unlisted (2) pages are reachable by direct URL but not listed in the navigation.
  Route order matters: `/post`, `/artikel`, `/p/*`, `/login`, `/logout` are
  registered before the `/:pageSlug` catch-all, so those slugs are reserved.
* `navbar.ejs` renders no Sign in / Sign out controls: website login and logout belong to the
  Angular CMS (`<CMS_URL>/login`, `<CMS_URL>/logout`, session bridge `POST /api/v1/auth/session`).
  `login` (global Boolean from `server.js`) and `sessionUser` (set by `loadSessionUser`) are still
  available in every view for views that must know the login state (e.g. the Quill editor widgets
  in `posts.ejs` / `pages.ejs`). Views must not assume `sessionUser` is defined (`error/404`
  renders outside the web router); use `typeof sessionUser !== 'undefined'`. The `login` global is
  set for every EJS render, so `if (login)` works without a guard outside the web router.
* Website auth is session-based, API auth is JWT-based: `req.session.user = { id, name, email,
  role, loginAt }` (never the password hash). The session is created only by
  `POST /api/v1/auth/session` (Bearer JWT from the CMS Angular login -> `storeSessionUser`, which
  regenerates the session id) and removed by `POST /logout` or `DELETE /api/v1/auth/session`
  (`destroySession`); `GET /login` and `requireSessionUser` redirect to `<CMS_URL>/login`, so there
  is no user-supplied redirect target anymore. Protect a page by adding
  `requireSessionUser` to its route. The default store is `MemoryStore`, so sessions die on restart.
* Static assets live in `public/` and are served from `/`; login-only system assets live in
  `system/public/` and are served at `/system/...` (guests get `404`), except the two files in
  `PUBLIC_SYSTEM_ASSETS` (`/system/styles/drag-and-drop.css`, `/system/js/cms-editor.js`).
  Since the `cms-footer.ejs` revision both are loaded ONLY from the login-only `cmsFooter` markup
  (`system/view/admin/partials/cms-footer.ejs`): `themes/view/partials/head.ejs` no longer loads
  them (nor `/env.js`), so guest pages never request them. `/system/js/cms-editor.js` MUST stays
  inside `system/public/js/`; it initialises Quill for `posts.ejs` etc. CSP is disabled in
  `server.js` (`helmet({ contentSecurityPolicy: false, frameguard: false })`, plus a
  `frame-ancestors`-only CSP header for the CMS iframe) so views can use external CDNs freely;
  `themes/view/posts.ejs` prints the global `cmsFooter` variable, which holds the
  `system/view/admin/partials/cms-footer.ejs` markup: `cms-editor.js` (`defer`),
  `drag-and-drop.css`, `/env.js`, pinned Quill CSS + JS CDN tags (version + SRI); offline copies
  may be vendored under `public/assets/vendor/`.
* Static caching (`server.js`): `/system` (login-only system assets) is served with `maxAge: 0`,
  every other file under `public/` is served with `maxAge: '1h'` plus an automatic ETag.
  Consequences: `/system/**` (editor scripts) always revalidates, while an edited `/assets/...`
  or `/upload/...` file may still be served from the
  browser cache for up to 1 hour in development. Use a version query
  (`/assets/css/<name>.css?v=2`) or a hard reload (Ctrl+F5) when verifying asset changes; HTML views
  are never cached by the server.

## 11. Installation wizard (`/install`) - isolated subsystem

Everything lives in `install/`; never spread installer code into `system/controller/`, `themes/view/`, or
`system/router/`. `server.js` only mounts it: `app.use('/install', require('./install'))`.

| Route | Purpose |
| --- | --- |
| `GET /install` | Gate: redirects to step 1, shows `locked.ejs` when `installed.lock` exists |
| `GET/POST /install/database` | Step 1: test connection (`action=test`) or create DB + run `schema.sql` |
| `GET/POST /install/admin` | Step 2: upsert admin (bcrypt), optional editor + 3 demo pages + 4 demo posts (`install/lib/demo-content.js`) |
| `GET /install/selesai` | Step 3: summary (counts users/pages/posts via `inspectInstall`); `.env` and lock file are written during step 2 POST |
| `GET /install/install.css` | Installer stylesheet (separate from `public/assets`) |

Guard rails to preserve:

* `NODE_ENV=production` disables the wizard entirely (`disabled.ejs`).
* `install/installed.lock` locks it after a successful run. Re-run only via `/install?force=1`
  (schema re-runs; existing data is not deleted). The lock is git-ignored but **present** in this
  working copy, so `/install` currently shows the locked page.
* CSRF: hidden `_csrf` compared with `crypto.timingSafeEqual`; sessions are in-memory with a
  30-minute TTL (`install/lib/store.js`), so a restart clears sessions.
* `Cache-Control: no-store` on all wizard responses.
* Database name is validated against `^[A-Za-z0-9_]{1,64}$` before being used in SQL identifiers.
* Step 2 writes `.env` (preserving unknown keys) and generates a new `JWT_SECRET` and
  `SESSION_SECRET`. **The server must be restarted** after installation for the new `.env` to apply.

---

## 12. Recipes

### 12.1 Add a new API resource (example: `categories`)

1. `system/database/schema.sql`: add the table (InnoDB, utf8mb4, explicit keys). Optionally seed it in
   `system/database/setup.js`.
2. `system/model/category.model.js`: mirror `post.model.js` style - `const db = require('./db')`,
   exported async functions, `db.query` with `?` placeholders, whitelist for partial updates.
3. `system/controller/api/category.controller.js`: `asyncHandler`, `HttpError`, `cleanText`,
   `getPagination`/`buildMeta`, `success`/`created`. Never write SQL here.
4. `system/validation/category.validation.js` for the rule chains, then `system/router/api/category.router.js`
   with `validate` + `authenticate` + `authorize('admin')` where needed.
5. `system/router/api/index.js`: `router.use('/categories', categoryRouter);`
6. Document it in `README.md` (endpoint table) and in this file (section 9).

### 12.2 Add a public page

1. Reuse the built-in controller: a new page is a `pages` row whose `pages.themes` names the view
   (`web.controller.js` -> `renderPage` renders `themes/view/<themes>.ejs`). Add a route in
   `system/router/web/index.js` only for a path outside the `/:pageSlug` pattern, and extend
   `web.controller.js` there — do NOT add a new `<name>.controller.js` under
   `system/controller/web/` (only `web.controller.js` is the public built-in; auth stays in `auth.controller.js`).
   Register the GET route keeping specific paths before catch-alls (`/post`, `/artikel`, and the
   `/p/<url>` regex are registered before `/:pageSlug` and `/:pageSlug/:postSlug`).
3. `themes/view/<name>.ejs` -> copy the structure of `themes/view/pages.ejs` or `themes/view/posts.ejs`, reuse
   `partials/head`, `partials/navbar`, `partials/footer`. Custom variables live outside system:
   `themes/controller/<name>.controller.js` -> export `async (locals, context) => ({ ... })` to add
   custom variables or manual queries for that view (see section 10). If the page needs an editor,
   return `asLogin(dataReturn)` so `post.content` holds the internal `[data-mirrel-editor]` Quill
   widget (`system/view/admin/partials/quill-editor.ejs`) and `post.title` + `post.h1`..`post.h6`
   hold the inline `[data-mirrel-contenteditable]` widget
   (`system/view/admin/partials/contenteditable.ejs`) - or pass `context.widgets(...)` rows through
   `asLoginWidgets(widgets, { login })` for widget editors (metadata table `widgets`) - and
   `widgetAddActionHtml(category, login)` (global) for the login-only Add Widget action bar
   printed by the view as `<%- pagesWidgetsAction %>` (`''` for guests); do not edit or
   include either partial from a theme and do not write `contenteditable` markup in the view - and print
   the global `cmsFooter` variable before `</body>`: `<%- cmsFooter %>` (from
   `res.locals.cmsFooter` in `server.js`: the `system/view/admin/partials/cms-footer.ejs` markup when
   `login` is true, `''` for guests - no `if (login)` wrapper and no `include()`, as in
   `themes/view/posts.ejs` and `themes/view/home.ejs`); it already contains `quill.snow.css`.
4. Layout per page is data too: set `pages.themes` to the view file name (`home` ->
   `themes/view/home.ejs`); an empty or unknown name falls back to `themes/view/pages.ejs` via
   `system/helper/theme.js` (`resolvePageView`). `webController.renderPage` passes one locals object:
   `title`, `page`, `theme`, `databaseError` (`null`), `navigation`, `posts`, `breadcrumb`,
   `children`, `pagination`. Views must read those keys instead of querying the DB again.
5. Menu entries are **data**, not code: create a row in `pages` (`status=1`, `presence=1`) instead
   of editing `partials/navbar.ejs`; `loadNavigation` picks it up automatically and `renderPage`
   forwards it as the `navigation` local.
6. Add styles to `public/assets/style.css` (no inline styles).

### 12.3 Add a column to `post`

1. Update `system/database/schema.sql`.
2. Add a one-off `ALTER TABLE` note in your summary (there is no migration runner).
3. Add the column to `COLUMNS`/`SELECT_FIELDS` (if it should be returned) and to
   `UPDATE_ALLOWED_FIELDS` (if it is updatable) in `system/model/post.model.js`; extend `create()`.
4. Validate it in `system/validation/post.validation.js`, normalize it in
   `system/controller/api/post.controller.js` (sanitize text/HTML), and render it in the EJS views.
5. Run `npm run db:setup` or apply the `ALTER TABLE` manually, then smoke-test create + update.

### 12.4 Add a helper

* Put it in `system/helper/<name>.js`, pure functions only, JSDoc + `module.exports` object.
* No side effects, no `req`/`res`, no DB access.

### 12.5 Change system/validation/error messages

* Validation rules live in `system/validation/<resource>.validation.js`; messages are the second argument
  of `.withMessage()`. Routers only mount those chains.
* Keep the language consistent with neighbouring messages in the same file.

---

## 13. Verification workflow (no test suite)

Never report "done" without running at least steps 1-3.

```powershell
# 1. Syntax check every file you touched
cd c:\nodejs\mirrel9\server
node --check server.js
node --check system\controller\web\web.controller.js

# 2. Boot on an isolated port so you do not disturb a running dev server
$env:PORT='3999'; $p = Start-Process node -ArgumentList 'server.js' -PassThru -WindowStyle Hidden; Start-Sleep -Seconds 4

# 3. Smoke-test API + pages
Invoke-WebRequest http://localhost:3999/api/v1/health -UseBasicParsing | Select-Object -ExpandProperty Content
Invoke-WebRequest http://localhost:3999/ -UseBasicParsing | Select-Object StatusCode
Invoke-WebRequest http://localhost:3999/berita -UseBasicParsing | Select-Object StatusCode
Invoke-WebRequest http://localhost:3999/tentang-kami -UseBasicParsing | Select-Object StatusCode
Invoke-WebRequest 'http://localhost:3999/?data=json' -UseBasicParsing | Select-Object StatusCode   # expect 200, Content-Type application/json
(Invoke-WebRequest 'http://localhost:3999/berita?data=json' -UseBasicParsing).Headers['Content-Type']   # application/json; charset=utf-8
Invoke-WebRequest http://localhost:3999/berita/panduan-cepat-rest-api-dengan-jwt -UseBasicParsing | Select-Object StatusCode
Invoke-WebRequest http://localhost:3999/post -UseBasicParsing | Select-Object StatusCode
Invoke-WebRequest http://localhost:3999/p/berita -UseBasicParsing | Select-Object StatusCode   # expect 301 -> /berita
Invoke-WebRequest http://localhost:3999/artikel -UseBasicParsing | Select-Object StatusCode   # expect 301 -> /post
try { Invoke-WebRequest http://localhost:3999/tidak-ada -UseBasicParsing | Out-Null } catch { "404 check: $($_.Exception.Response.StatusCode.value__)" }   # expect 404
try { Invoke-WebRequest http://localhost:3999/tentang-kami/panduan-cepat-rest-api-dengan-jwt -UseBasicParsing | Out-Null } catch { "cross-page post check: $($_.Exception.Response.StatusCode.value__)" }   # expect 404

# 4. Login website (session) lewat CMS: /login redirect, session bridge, /logout clear + redirect CMS
curl.exe -s -o NUL -w "%{http_code} %{redirect_url}`n" http://localhost:3999/login          # 302 http://localhost:4200/login (CMS_URL)
curl.exe -s -o NUL -w "%{http_code}`n" http://localhost:3999/akun                          # 404 (route removed)
$token = (Invoke-RestMethod http://localhost:3999/api/v1/auth/login -Method Post -ContentType 'application/json' -Body '{"email":"admin@mirrel9.local","password":"Admin#12345"}').data.token
$s = New-Object Microsoft.PowerShell.Commands.WebRequestSession
Invoke-RestMethod http://localhost:3999/api/v1/auth/session -Method Post -WebSession $s -Headers @{ Authorization = "Bearer $token" } | Out-Null   # sets cookie mirrel9.sid
(Invoke-WebRequest http://localhost:3999/ -WebSession $s -UseBasicParsing).Content -notmatch 'Sign (in|out)'     # True (navbar has no login UI; login lives in the Angular CMS)
curl.exe -s -o NUL -w "%{http_code} %{redirect_url}`n" -b $s -X POST http://localhost:3999/logout   # 302 http://localhost:4200/logout
curl.exe -s -o NUL -w "%{http_code}`n" -X DELETE http://localhost:3999/api/v1/auth/session   # 200 (website session cleared)

# 5. Stop the temporary server
Stop-Process -Id $p.Id -Force; Remove-Item Env:PORT
```

Additional checks when relevant:

* Authenticated flows: login, then call `GET /auth/me`, `GET /pages/1/posts` and one write endpoint
  with the token.
* Relation guards: `DELETE /api/v1/pages/<id>` must answer `409` while the page still owns posts.
* Seeded relation: `SELECT id, pagesId, slug FROM post` after `npm run db:setup` must show real page
  ids (1-3 on a fresh database), never `0`. A `pagesId` of `0` means `seedPages` returned an empty
  `url -> id` map (typically a dropped `const [result]` on the `pages` INSERT).
* Database not ready: the app must still boot (warn only), `/` must render `databaseError`, and the
  navigation menu must render empty instead of crashing.
* HTML output: confirm the page contains expected markers (e.g. `<title>`, `site-footer`) rather
  than only checking the status code.
* Do not leave background servers running; state clearly what you started and stopped.

---

## 14. Security checklist (copy into every review)

- [ ] No SQL string concatenation with user input; only `?` placeholders / whitelisted identifiers.
- [ ] No `password` field in any response or view (`userModel` already excludes it; `login` strips it).
- [ ] Post HTML goes through `cleanHtml`; plain text through `cleanText`.
- [ ] EJS output uses `<%= %>` unless content is sanitized/trusted (`post.content`, editor fields rendered by `asLogin`, includes).
- [ ] Auth rules unchanged on protected routes: `authenticate` + `authorize('admin','editor')`.
- [ ] Unpublished posts (`status = 0`) and Disable (0) / hidden pages stay invisible to guests (API and web); Unlisted (`status = 2`) pages stay out of lists and navigation but remain reachable by direct URL.
- [ ] No secrets in code, logs, commits, or docs. `.env` stays git-ignored.
- [ ] `helmet` stays enabled for its other headers, CSP stays intentionally off
  (`contentSecurityPolicy: false` in `server.js`; only `frame-ancestors`, from `FRAME_ANCESTORS`
  — sent only when it is an origin list or `none`, default `*`/empty sends no CSP header;
  no `<meta>` CSP in views), and third-party
  `<script>`/`<link>` tags are written directly with a pinned version + SRI `integrity`
  (currently Quill 2.0.3 in `system/view/admin/partials/cms-footer.ejs`) or vendored
  in `public/assets/vendor/`.
- [ ] Body size limits (`1mb`) and pagination caps preserved.
- [ ] CORS stays credential-scoped: an origin is reflected only when it is listed in
  `CORS_ORIGINS`/`CMS_URL`, and `Access-Control-Allow-Origin: *` is never combined with
  `Access-Control-Allow-Credentials: true`.
- [ ] Website session is created only by `POST /api/v1/auth/session` (Bearer + `authenticate`) and
  destroyed by `POST /logout` / `DELETE /api/v1/auth/session`; `GET /login` and
  `requireSessionUser` redirect to `<CMS_URL>/login` (no user-supplied redirect target).
- [ ] Uploads: `POST /api/v1/uploads/clipboard` keeps `authorize('admin','editor')`, multer
  `memoryStorage`, field `image`, the 5 MB limit, the magic-byte re-check in the controller,
  UUID filenames (never the client filename, stored in `clipboard.fileName`), and the
  `tableName='post'`/`tableField='content'`/existing-`post` `tableId` checks before anything is
  written or inserted into `clipboard`.
- [ ] File manager (`/api/v1/files`): `authorize('admin','editor')`, every path runs
  `folderProblem()`/`nameProblem()` + `path.resolve()` containment inside `public/upload`, symlinks
  are refused/skipped, upload extensions are allowlisted and magic bytes are verified before
  writing, collisions are auto-suffixed (never overwrite), and `DELETE` on the `clipboard` folder
  also removes the matching `clipboard` rows.
- [ ] Errors returned to clients contain no stack traces in production (`NODE_ENV`).

## 15. Known pitfalls and troubleshooting

| Symptom | Cause | Fix |
| --- | --- | --- |
| `Failed to lookup view "home"` / `ENOENT` after restructuring | View moved or `res.render` path stale; a long-running `node` process keeps a cached view | Match the real file path under `themes/view/`, then restart the process |
| `Could not find the include file ...` | include path must be relative to the including file (`partials/...` from `themes/view/`, `../partials/...` from `themes/view/error/`) | Adjust the path, not the views root |
| Page still renders `themes/view/pages.ejs` although `pages.themes` is set | theme file `themes/view/<themes>.ejs` is missing, the name has characters outside `[a-z0-9_-]`, or the running `node` process predates the change | create the view file with a safe name and restart the process; unknown themes only log `[WEB] Tema "..." tidak ditemukan` (theme "..." not found) once and fall back to `pages` |
| Theme controller file ignored / 500 on a view | `themes/controller/<view>.controller.js` does not export a function (warns once: `harus mengekspor function` = "must export a function"), or the exported function threw | export `async (locals, context) => ({ ... })`; runtime/syntax errors surface as `error/500` and are logged by `errorHandler` - fix the controller file, then reload |
| `?data=json` still returns HTML | the running `node` process predates `system/helper/request.js`, or the query value is not exactly `json` | restart the process and call `/?data=json` (case-insensitive) |
| `currentPath is not defined` / `year is not defined` | rendering a view without the global locals from `server.js` | render through the app, or pass the locals explicitly |
| `Incorrect arguments to mysqld_stmt_execute` with `LIMIT ?` | someone switched to `pool.execute` | use `pool.query` (already the case in `system/model/db.js`) |
| API returns 503 for everything | MySQL not running / wrong `.env` credentials | start MySQL or run `npm run db:setup`; check `DB_*` values |
| `/install` shows "installation finished" | `install/installed.lock` exists (it does in this copy) | expected; use `/install?force=1` only when a reinstall is intended |
| `Port 3000 is already in use` | another instance (nodemon/plain node) is running | stop it or start with `PORT=3999` |
| `npm test` fails immediately | placeholder script | ignore; verify manually as in section 13 |
| `npm run seed:dummy` fails | `scripts/` folder does not exist | implement the script first, or do not use it |
| Empty post list but no error | no `status = 1` rows yet | create a published post via API or run `npm run db:setup` |
| Unpublished post 404 although it exists | guest request or web route | expected; authenticate / set `status = 1` |
| `/p/<url>` always 404 | `pages.url` differs from the requested path, or the page is `status = 0` / `presence = 0` | `/p/<url>` now 301-redirects to `/<slug>`; check `SELECT id,slug,url,status,presence FROM pages` and open `/<slug>` |
| `/<slug>` 404 although the row exists | the page is `status = 0` (Disable) or `presence = 0`, or the slug is NULL | set `status = 1` (or `2` for Unlisted), `presence = 1`, and fill `pages.slug` (`npm run db:setup` adds the column/index) |
| A page's slug never resolves | slug collides with a reserved route (`post`, `artikel`, `p`, `login`, `logout`, `install`, `api`, `assets`) | choose another slug; reserved paths are matched by earlier routes |
| `POST /api/v1/auth/login` always `401` with the demo credentials | the database was seeded with other `ADMIN_EMAIL` / `ADMIN_PASSWORD` values, or the user row was changed | `SELECT id,email,role FROM users`; re-seed (`npm run db:setup`) or update the password through the API |
| The website still treats the visitor as a guest after logging in at the CMS (no editor widgets, `login` false) | the CMS `POST /api/v1/auth/session` call did not store the cookie: origin missing from `CMS_URL`/`CORS_ORIGINS`, `withCredentials` not sent, or the cookie blocked (see the cookie notes above) | check the response has `Access-Control-Allow-Origin: <cms origin>` + `Access-Control-Allow-Credentials: true` and `Set-Cookie: mirrel9.sid=...`, then reload the EJS page |
| Logged in, but the next request is a guest again | cookie not sent: `NODE_ENV=production` forces `secure: true` on plain HTTP, the request is a cross-site iframe while the cookie is `SameSite=Lax` (default, or the HTTP fallback of `SESSION_COOKIE_SAMESITE=none`), or the browser blocks third-party cookies | serve HTTPS (behind a TLS proxy set `TRUST_PROXY`), set `SESSION_COOKIE_SAMESITE=none`, or allow cookies in the iframe |
| Session disappears after a restart | default `MemoryStore` is in-process only | expected in development; use a persistent store (e.g. `express-mysql-session`) for production |
| `GET /login` renders the 404 page or a page slug | auth router not mounted before the `/:pageSlug` catch-all | keep `router.use('/', authRouter)` above `router.get('/:pageSlug', ...)` in `system/router/web/index.js` |
| `GET /login` shows no form at all | expected: the website login is the Angular CMS screen (`CMS_URL`), the server only redirects | open the CMS login screen, or point `CMS_URL` at the right origin |
| `sessionUser is not defined` in a view | view rendered outside the web router (e.g. an error page) | guard with `typeof sessionUser !== 'undefined' && sessionUser` before reading it |
| `Unknown column 'p.slug' in 'field list'` | older database without `pages.slug` | run `npm run db:setup` (it runs `syncPagesSchema`) or `ALTER TABLE pages ADD COLUMN slug VARCHAR(250) NULL, ADD UNIQUE INDEX uq_pages_slug (slug)` |
| `Unknown column 'p.h6' in 'field list'` | older `post` table without `h6` | run `npm run db:setup` (it runs `syncPostSchema`) or `ALTER TABLE post ADD COLUMN h6 MEDIUMTEXT NOT NULL AFTER h5` |
| `DELETE /pages/:id` answers 409 | the page still has child pages or posts (`post.pagesId`) | move/delete the children or posts first |
| UTF-8 characters look broken in SQL output | DB/table charset mismatch | keep `utf8mb4` / `utf8mb4_general_ci` as in `schema.sql` |
| Quill on `/post/:slug` does not render (console: `Quill is not defined` / `Failed to find a valid digest` / toolbar unstyled) | script order broken (`cms-editor.js` before Quill), a CDN file 404s, an SRI `integrity` hash no longer matches the pinned CDN file, the `system/view/admin/partials/cms-footer.ejs` include or the `[data-mirrel-editor]` holder (from `system/view/admin/partials/quill-editor.ejs` rendered by `asLogin`) is missing, the CSS Snow link is missing from `cms-footer.ejs`, or the page is list mode (`post` local is null so the editor section is not rendered) | include `cms-footer.ejs` at the end of `<body>` only when `login` is true, keep `/system/js/cms-editor.js` (`defer`) in `cms-footer.ejs` together with the pinned Quill `<script>` (the deferred script runs after the classic CDN tags), update URL/version + `integrity` together, open a detail URL such as `/post/<slug>` for the Quill widget, and verify `post.title`/`post.h1`..`h6` come from `asLogin` (`contenteditable.ejs`, `[data-mirrel-contenteditable]`) rather than theme-written markup |
| An external CDN asset (Bootstrap CSS, font, iframe) is blocked | a CSP was re-enabled (`Content-Security-Policy` header present) or an `http://` asset is loaded on an HTTPS page | keep `helmet({ contentSecurityPolicy: false })` in `server.js` (or allowlist the URL if you re-enable CSP) and use `https://` URLs |
| An iframe (CMS Home screen, root `iframe.html`, or any outside page) shows "refused to connect" / "frame-ancestors" in the console | `frameguard` is back on (`X-Frame-Options: SAMEORIGIN`) or `FRAME_ANCESTORS` is an origin list that does not include the embedding origin (a `file://` page has `null` origin and never matches a list or `*`) | keep `frameguard: false` in `server.js`; set `FRAME_ANCESTORS=*` (or empty) to allow every ancestor, or add the embedding origin (dev CMS: `http://localhost:4200`) to the list; check the `[APP] Iframe framing: ...` startup log |
| `npm install` / `node server.js` prints `EBADENGINE` or fails on `sanitize-html` | Node is older than 22.12.0; the installed `sanitize-html` 2.18.2 declares `engines.node >= 22.12.0` (`package.json` has no `engines` field, so npm only warns) | install Node 22.12+ (22 LTS or 24 LTS) and check `node -v` |
| Theme CSS/JS change is not visible in the browser | `public/` static files are cached for 1 hour (`maxAge: '1h'`); only `/system` uses `maxAge: 0` | hard reload (Ctrl+F5) or append `?v=<n>` to the asset URL in the view |
| Saved content lost its wrapper markup (`div`, `class`) or an `<iframe>` disappeared | `cleanHtml()` allowlist strips those tags/attributes on save (`system/helper/sanitize.js`) | keep layout markup in the EJS view; see `agent-cms.md` section 8.4 |
| Pasted image disappears after saving | the image was stored as a `data:` URL (older build or direct HTML paste) and `cleanHtml()` stripped it on save | paste again with the current `cms-editor.js` (uploads to `/api/v1/uploads/clipboard`), or upload the file and reference the `/upload/clipboard/...` URL; check the browser console for `[MIRREL] Clipboard image upload failed` |
| Clipboard upload fails (`401`/`403`/`400`/`413`/`422`) | no `/login` session or Bearer token (`401`), role not `admin`/`editor` (`403`), wrong field/MIME/non-image bytes (`400`), file > 5 MB (`413`), or missing/invalid `tableName`/`tableField`/`tableId` / unknown `post.id` (`422`) | log in as admin/editor, send field `image` with a real PNG/JPEG/GIF/WebP <= 5 MB plus `tableName=post`, `tableField=content`, `tableId=<existing post.id>`; see `public/upload/clipboard/README.md` |
| `clipboard` table stays empty after a successful upload | running code predates the `clipboard` insert, or the row was inserted elsewhere (check `SELECT * FROM clipboard ORDER BY id DESC`) | the controller inserts one row per successful upload right after writing the file; if the `clipboard` table is missing on an older database, run `npm run db:setup` (schema.sql uses `CREATE TABLE IF NOT EXISTS`) |
| `/upload/clipboard/<uuid>.<ext>` answers `404` | file was removed, `server/public` static serving changed, or the upload request failed before writing | check `server.js` still serves `public/` at the root and the file exists in `public/upload/clipboard/`; the controller recreates the folder on the next upload |

## 16. Definition of done (what your final message must contain)

1. **What changed** - short bullet list per file (path + reason).
2. **Verification evidence** - commands you ran and their results (status codes, JSON snippets,
   rendered markers). Mention the port used and that the process was stopped.
3. **Risks / follow-ups** - migrations, restarts, seed data, `.env` changes, or anything you could
   not test (for example: no MySQL available).
4. **No hidden work** - never claim you ran something you did not. If a step was impossible,
   say why.

## 17. Quick reference

```text
Add API feature : schema -> model -> system/controller/api -> validation -> system/router/api -> system/router/api/index -> docs
Add web page    : system/controller/web -> system/router/web -> themes/view + partials -> optional themes/controller/<view>.controller.js -> public/assets
Menu entry      : insert a `pages` row (status=1, presence=1) -> navigation loads automatically
Auth            : authenticate / optionalAuthenticate / authorize('admin','editor')
Website login   : GET /login -> 302 <CMS_URL>/login ; CMS calls POST /api/v1/auth/session (Bearer + withCredentials) -> req.session.user + cookie mirrel9.sid ; POST /logout -> destroySession -> 302 <CMS_URL>/logout
Errors          : throw new HttpError(status, message[, errors]) inside asyncHandler
Respond         : success(res, data, msg[, meta]) | created(res, data, msg) | fail(res, code, msg[, errors])
Paginate        : getPagination(req.query, { defaultLimit, maxLimit }) + buildMeta({ page, limit, total })
Text safety     : cleanText(value) for text, cleanHtml(value) for post HTML
Upload image    : POST /api/v1/uploads/clipboard (multipart `image` + `tableName=post` + `tableField=content` + `tableId=post.id`, admin/editor, <= 5 MB, magic bytes) -> /upload/clipboard/<uuid>.<ext> + `clipboard` row
Manage files    : /api/v1/files (GET /folders, GET /?folder=, POST / multipart `files` + `folder`, POST /folders, PUT / rename, DELETE / {folder,names[]}) -> `public/upload/**`, served at /upload/<path>; paths via `storage.js` rules + containment, types via `file-signature.js`
Slug            : uniqueSlug(rawSlug || title, (candidate) => postModel.slugExists(candidate, id))
Relation        : post.pagesId -> pages.id (validate the page, force the filter from the path)
Run             : npm run dev | npm start | npm run db:setup
Check           : node --check <file> && boot on an isolated PORT && smoke-test pages/endpoints
```
