# AI Agent Handbook - Custom CMS (plain HTML template -> EJS view + theme controller)

This document explains how to use the MIRREL 9 custom CMS layer **without changing `system/` or
`server.js`**: turning a plain (static) HTML template into a CMS page rendered by Express + EJS,
adding custom variables/database queries through a theme controller, then registering the page as
data in the `pages` table.

Readers: theme users/developers and AI AGENTS that install templates automatically.
All paths in this document are relative to the `server/` folder (e.g. `themes/view/...` = `server/themes/view/...`).

Related documents:
- `README.md` - general user guide (preparation, API, website pages).
- `themes/view/README.md` - quick concept of theme views: files, locals inheritance (`web.controller.js` -> `themes/controller/*.js` -> `*.ejs`), `asLogin`, `?data=json`.
- `themes/controller/README.md` - theme controller contract (`locals`, `context`), `asLogin` source (`system/helper/editor.js` + `server.js:21`).
- `AI-AGENT/folder.md` - folder edit rules and theme controller summary.
- `AI-AGENT/agent-server.md` - core `system/` code handbook (full schema, API, conventions).
- `AI-AGENT/vendor.md` - vendor/Quill asset notes.
- `public/upload/clipboard/README.md` - clipboard image upload contract (`POST /api/v1/uploads/clipboard` + `clipboard` table row) used by the Quill editor.

---

## 1. Quick summary

One custom page = **3 things**:

| # | Requirement | Required? | Location |
| --- | --- | --- | --- |
| 1 | View template | Required | `themes/view/<name>.ejs` |
| 2 | Theme controller (custom variables / DB queries) | Optional | `themes/controller/<name>.controller.js` |
| 3 | Page data in the `pages` table (`slug`, `themes = <name>`) | Required | via `POST /api/v1/pages` (or admin/DB) |

Static assets (CSS, JS, images, fonts) are stored in `public/` and accessed through absolute URLs
`/assets/...` or `/upload/...`. Images pasted into the Quill editor are uploaded automatically to
`POST /api/v1/uploads/clipboard` and stored in `public/upload/clipboard/`, so their `src` is a
relative `/upload/clipboard/<uuid>.<ext>` URL. Each upload also inserts a `clipboard` row pointing
at the owner (`tableName = 'post'`, `tableField = 'content'`, `tableId = post.id`,
`fileName = '<uuid>.<ext>'`, `inputBy`/`updateBy` = uploader id).

Existing examples in the repo: `themes/view/about.ejs` + `themes/controller/about.controller.js`
(still an empty example) and the built-in pages `home.ejs`, `pages.ejs`, `posts.ejs`.

---

## 2. Mandatory rules (non-negotiable)

1. **Do not edit `system/**` or `server.js`.** All page customization lives in `themes/view/**`,
   `themes/controller/**`, `public/**`, and database data.
2. **Do not create new web controllers in `system/controller/web/`.** The built-in system controllers
   are only `web.controller.js` (`/` + `/<slug>` + legacy `/p/<url>` + `/post` + `/post/:slug` +
   `/<pageSlug>/<postSlug>`), plus `auth.controller.js` for the `GET /login` / `POST /logout`
   redirects (login itself lives in the Angular CMS). Custom pages use theme controllers in
   `themes/controller/`.
3. **One view = one top-level file in `themes/view/`.** The theme name must match the regex
   `^[a-z0-9][a-z0-9_-]*$` (lowercase letters, digits, `-`, `_`; no spaces, dots, or `/`).
   `themes/view/sub/foo.ejs` cannot be selected through `pages.themes`.
4. **The controller file name must match the view name**: `themes/view/about.ejs` ->
   `themes/controller/about.controller.js`. When it does not exist, the system still runs with the
   built-in locals.
5. **EJS views must not query the database.** All queries/data live in the theme controller (or the
   built-in system locals) and are returned as variables for the view.
6. **Static assets are not stored in `themes/view/`.** Put them in `public/` and reference them with
   absolute paths (`/assets/...`, `/upload/...`).
7. **Escape by default.** Use `<%= %>` for all data; `<%- %>` only for HTML that is already
   sanitized (e.g. `post.content` saved through the API) or `include()`. What "sanitized" means is
   defined by the `cleanHtml()` allowlist in section 8.4.
8. **Do not add new routes/POST handlers.** The theme layer cannot register new endpoints.
   Forms that need their own endpoint (e.g. a contact form) must use an external service or be built
   by the core code owner in `system/`.
9. **Do not overwrite files owned by other pages** unless asked: `partials/*`, `public/assets/style.css`,
   existing views. For a new template, create separate asset files (e.g. `/assets/css/<name>.css`).
10. **No inline styles/event handlers** (repo convention): put CSS in a `.css` file and JS in a `.js`
    file. External CDNs are allowed (CSP is disabled in `server.js`), but pin the version + SRI like
    the examples in `themes/view/partials/head.ejs` and
    `system/view/admin/partials/cms-footer.ejs`.
11. **All code, comments, documentation, and UI copy must be written in English** (JSDoc, inline
    comments, EJS `<%# ... %>` blocks, developer-facing logs and messages, labels/UI text). English
    is the primary language of this project: never add new Indonesian copy; legacy Indonesian
    strings in runtime copy (API messages, demo seed content) are translated to English when the
    file is touched. This applies to every new or modified file; update comments in a file you
    touch.

---

## 3. How a custom page works

### 3.1 Request flow

```text
GET /            -> web.controller.landing   -> pages where landingPage = 1 -> renderPage()
                   (no landing page / DB down -> fallback themes/view/home.ejs + home.controller.js)
GET /<slug>      -> web.controller.pageDetail     -> pages where slug = <slug>   -> renderPage()
GET /<page>/<p>  -> web.controller.postDetailByPage -> themes/view/posts.ejs  + posts.controller.js
GET /post        -> web.controller.postList        -> themes/view/posts.ejs  + posts.controller.js
GET /post/<slug> -> web.controller.postDetail       -> themes/view/posts.ejs  + posts.controller.js

renderPage(page):
  1. take the page's posts (pagesId = page.id, status = 1, limit default 10, max 24)
  2. navigationRows from the loadNavigation middleware (pages status=1 & presence=1)
  3. view = resolvePageView(page.themes)
  4. locals = { title, page, theme, databaseError: null, navigation, posts,
                breadcrumb, children, pagination }
  5. viewLocals = applyThemeController(view, locals, buildThemeContext(req, res))
  6. ?data=json -> res.json(viewLocals); otherwise -> res.render(view, viewLocals)
```

A page is publicly reachable only when `pages.status = 1` **and** `pages.presence = 1`; otherwise 404.

`GET /` follows the `pages.themes` column of the page with `landingPage = 1` (so the landing page can
also use a custom view, it does not have to be `home.ejs`).

### 3.2 View name resolution (`system/helper/theme.js`)

| `pages.themes` | Rendered view |
| --- | --- |
| empty | `themes/view/pages.ejs` (default page) |
| `default` | `themes/view/pages.ejs` |
| `about` and `themes/view/about.ejs` exists | `themes/view/about.ejs` |
| `about` but the file is missing / the name is unsafe | `themes/view/pages.ejs` + warning `[WEB] Tema "about" tidak tersedia ...` (actual log text: theme "about" is not available) |
| `Home` / ` home ` | normalized with `trim().toLowerCase()` -> `home` |

The same theme name is used to find the theme controller (so `themes = 'about'` calls
`themes/controller/about.controller.js` when present).

### 3.3 Theme controller invocation

```js
const viewLocals = await applyThemeController(view, locals, buildThemeContext(req, res));
// - file missing            -> locals returned as is
// - return is not an object -> locals returned as is (arrays/null ignored)
// - return object           -> { ...locals, ...extra } (same key overrides the built-in value)
```

Outside `NODE_ENV=production`, the controller file is re-`require`d on every request, so controller
and view edits apply immediately without a restart. EJS views are hot-reloaded in non-production mode
as well.

`?data=json` (e.g. `/about?data=json`) returns `viewLocals` as JSON before the EJS render - the
fastest way to inspect locals + controller output without reading HTML.

---

## 4. Data contract for custom views

### 4.1 Built-in locals from `renderPage` (`/<slug>` pages and the landing page)

| Key | Content |
| --- | --- |
| `title` | `page.name` (may be overridden by the theme controller) |
| `page` | complete `pages` table row (`id`, `name`, `slug`, `themes`, `metadataDescription`, `metadataKeywords`, `metadataImage`, `pagesId`, `landingPage`, `status`, `presence`, `sorting`, `href`, `hrefTargetBlank`, `url`, ...) |
| `theme` | the selected view name, e.g. `about` or `pages` |
| `databaseError` | `null` when normal; a message string when the DB is not ready (only on the `/` fallback) |
| `navigation` | menu tree from active `pages` (`{ ...page, href, children }`) |
| `posts` | posts belonging to this page (`limit` default 10, max 24, `?page=` for pagination); every row carries `pageSlug` |
| `breadcrumb` | array of `pages` rows from the root down to this page |
| `children` | array of direct sub-pages (`pages.pagesId = page.id`) |
| `pagination` | `{ page, limit, total, totalPages, hasPrevPage, hasNextPage }` |

Routes `/post`, `/post/:slug`, `/<pageSlug>/<postSlug>` are rendered by `web.controller.js` (not
through `renderPage`) using the view `themes/view/posts.ejs` + `themes/controller/posts.controller.js`
with different locals: `title, navigation, post, posts, page, related, search, category, pagination, login`.
Do not use `themes = 'posts'` for a `/<slug>` page, because `renderPage` sends page locals
(`page`, a `posts` list, `breadcrumb`, ...) which are not the shape of post detail locals.

### 4.2 Global variables in `res.locals` (automatic in every EJS view, no controller needed)

| Variable | Value |
| --- | --- |
| `currentPath` | `req.path` (to mark the active menu item) |
| `year` | current year (footer) |
| `appName` | `'MIRREL 9'` |
| `login` | boolean: `true` when a website login session is active |
| `cmsFooter` | `system/view/admin/partials/cms-footer.ejs` markup (`/system/js/cms-editor.js?v=<n>` `defer` + `/system/styles/drag-and-drop.css` + `/env.js` + Quill/Packery/Draggabilly CDN tags; all login-only, guests get none of them) when `login` is true, `''` for guests - print with `<%- cmsFooter %>` before `</body>` |
| `sessionUser` | session user object (`{ id, name, email, role, loginAt }`) or `null` |
| `formatDate(value, { withTime })` | formats like `"31 Januari 2026"` (Indonesian month name); empty value -> `"-"` |
| `truncate(value, length = 160)` | trims the text + `...` |
| `plainText(value)` | removes every HTML tag (for summaries/abstracts) |
| `pageHref(page)` | page URL: custom `href` -> `landingPage` `/` -> `/<slug>` -> `/p/<url>` |
| `postHref(post)` | post URL: `/<pageSlug>/<postSlug>` when `pageSlug` exists, otherwise `/post/<slug>` |

### 4.3 `context` for the theme controller

`context` = `{ req, res, params, query, db, label, post, widgets, asLogin, models, helpers }`.

| API | Result / notes |
| --- | --- |
| `await context.db.query(sql, params)` | array of result rows (mysql2 `pool.query`, `?` parameter binding). Throws when the DB is down -> wrap manual queries in `try/catch`. |
| `await context.label(name, fallback = '')` | `content` string of a label. Missing name -> auto-insert with `content = fallback` (or `name` when fallback is empty). Row exists but `content` is blank -> filled with the default. DB down -> default returned without insert. **`label.name` is max 50 characters.** |
| `await context.label.row(name)` | `{ id, name, content, href }` or `null` |
| `await context.label.all()` | object `{ name: content }` |
| `await context.post(key, options)` | one post object or `null`. Numeric `key` / `{ by: 'id' }` -> by id (read only); `{ by: 'category' }` -> the first post in that category (read only); default `{ by: 'slug' }` -> exact `slug` match then `slugify(key)` (underscores treated as `-`), and when still missing it **auto-inserts** a default post (`slug`, `pagesId` 0, `status` 1, `title = key`). Default is `status = 1` only; `{ status: null }` for all statuses; `{ pagesId }` restricts to a page. DB down -> `null`. |
| `await context.post.all(options)` | array of posts (`limit` default 20, ordered by `sorting` ASC then newest `publishedDate`). Options: `limit`, `offset`, `status` (default 1), `pagesId`, `usersGroupId`, `category`, `search`. DB error -> `[]`. |
| `await context.widgets(category, options)` | array of active widgets (`status = 1`) in that `category`, ordered by `sorting` then `id`. A non-empty category without data -> auto-inserts one default widget (`title = category`, `status = 1`, `sorting = 999`). Empty category -> all active widgets. Options: `{ status, pagesId, login, table }` (global widgets with `pagesId IS NULL` are included as well); `login: true` passes the rows through `asLoginWidgets` (editor markup), `table` overrides the CMS editor alias (default `widgets`). Every row always has `action` (login-only widget card markup, `''` for guests). DB error -> `[]`. |
| `await context.getWidget(category, options)` | one-call shortcut: same as `context.widgets(category, { ...options, login: res.locals.login })`; always an array of widget objects (original rows for guests, editor markup when logged in) with `action` already stamped for the view. Example: `const pagesWidgets = await context.getWidget('pagesWidgets');` - no mapping needed in the controller. |
| `widgetAddActionHtml(category, login)` | global function (`system/helper/editor.js`, also `context.widgetAddActionHtml(category, options)` with `login` already read from `res.locals.login`, and `context.helpers.editor.widgetAddActionHtml`): login-only **Add Widget** action bar markup - `<div class="mirrel9-cms-widget-actions">` + `<button type="button" class="mirrel9-btn-primary" data-mirrel-action="add-widget" data-mirrel-widget-category="<category>">Add <category></button>` + `<span data-mirrel-widget-status role="status" aria-live="polite"></span>`. Returns `''` when `login` is false/omitted (the endpoint needs a login session), so a view prints `<%- pagesWidgetsAction %>` with no `if (login)` branch. Second argument may be an options object `{ login, label, pagesId }`: `label` = custom button text, `pagesId` -> `data-mirrel-pages-id` (page-scoped widget). Category/label are HTML-escaped; default category `pagesWidgets`. Example: `const pagesWidgetsAction = widgetAddActionHtml('pagesWidgets', login);` |
| `await asLogin(dataReturn)` | global function (`system/helper/editor.js`, also `context.asLogin` / `context.helpers.editor.asLogin`): pass the controller's returned locals. When `dataReturn.login` is true and `dataReturn.post` exists -> returns a copy with every editable field replaced by internal widget markup: `post.content` by the full-toolbar Quill widget (`system/view/admin/partials/quill-editor.ejs`) and `post.title` + `post.h1`..`post.h6` by the inline contenteditable widget (`system/view/admin/partials/contenteditable.ejs`); both holders carry `mirrel-data-json="{ id, table, field }"`. Theme views print `<%- post[field] %>` directly (no `if (login)` branch); `system/public/js/cms-editor.js` saves the focused inline field with Ctrl+S through `PUT /api/v1/cms/posts/:id` body `{ field, content }`. When `login` is false / no post -> returns `dataReturn` unchanged (original field values). The original post object is never mutated; render failure -> `dataReturn` unchanged + warning, never throws. Example: `return asLogin(dataReturn);` |
| `await asLoginWidgets(widgets, { login, table })` | global function (`system/helper/editor.js`, also `context.asLoginWidgets` / `context.helpers.editor.asLoginWidgets`): same editor conversion for an array of widget rows (`context.widgets(...)`). When `login` is true -> returns a new array where every row has `title` + `h1`..`h6` replaced by inline contenteditable widgets and `content` by the full-toolbar Quill widget, with `mirrel-data-json="{ id, table: 'widgets', field }"` so `cms-editor.js` saves via `PUT /api/v1/cms/widgets/:id`. `login` false / empty array -> array unchanged; original rows never mutated; render failure -> original array + warning. Every returned row also carries `action` (login-only widget card markup: `.mirrel9-drag-handle` + `.mirrel9-delete-handle` + Edit button, `''` for guests) - built by the global `widgetActionHtml(id)` / `widgetActionRows(widgets, login)` (`system/helper/editor.js`, also `context.widgetActionHtml` / `context.widgetActionRows`), so normally you never call them yourself. Theme views print `<%- widget[field] %>` directly (no `if (login)` branch). Example: `const pagesWidgets = await asLoginWidgets(await context.widgets('pagesWidgets'), { login });` (or the shortcut `await context.getWidget('pagesWidgets')`). |
| `context.models.label/page/post/user/widget` | ready-made models (`findAll`, `findById`, `findBySlug`, `findLandingPage`, `findNavigation`, `create`, `update`, `remove`, etc.; see `system/model/*.model.js`) |
| `context.helpers.format/sanitize/slug/pagination/navigation/label/post/widgets/editor` | system helpers: `formatDate`/`truncate`, `cleanHtml`/`cleanText`, `slugify`/`uniqueSlug`, `getPagination`/`buildMeta`, `pageHref`/`postHref`/`buildNavigation`/`findBreadcrumb`, plus the `label`, `post`, `widgets`, and `editor` helpers |
| `context.req/res`, `context.params`, `context.query` | Express request; `query` is useful for custom filters/pagination (`?page=`, `?search=`) |

Auto-insert note: calls to `label(...)`, `post('<slug>')`, and `widgets('<category>')` **write to the
database** when the data does not exist yet. Use stable, short key names; the fallback text becomes
the initial content that can later be edited through the `label`/`widget`/`post` tables.

### 4.4 Important table columns (summary; full schema in `AI-AGENT/agent-server.md` section 8)

- **`pages`**: `id`, `pagesId` (parent, 0 = root), `name`, `slug` (unique, URL `/<slug>`), `url` (legacy
  `/p/<url>`), `themes` (view name), `metadataDescription`, `metadataKeywords`, `metadataImage`,
  `landingPage` (0/1), `status` (0/1), `presence` (0/1, shown in the menu), `sorting`, `href`,
  `hrefTargetBlank`, `ilock`, `post`, `inputBy`, `updateBy`.
- **`post`**: `id`, `pagesId`, `usersGroupId`, `category`, `slug` (unique), `title`, `h1`-`h6`, `img`,
  `publishedDate`, `content` (sanitized HTML), `sorting`, `status`, `inputBy`, `updateBy`;
  query results also carry `pageSlug`.
- **`label`**: `id`, `name` (VARCHAR 50), `content` (TEXT), `href` (VARCHAR 250).
- **`widget`**: `id`, `pagesId` (NULL = global), `category`, `title`, `h1`-`h5`, `img`, `href`,
  `content`, `publishedDate`, `sorting`, `status`.

### 4.5 Slugs and paths that pages must not use

The web router already uses the following paths, so `pages.slug` must not match them:
`post`, `p`, `login`, `logout`, `install`, `api`, `assets`, `upload`, `admin`. Slugs are a
single segment (letters/digits/`-`/`_`); input containing spaces is slugified by the API and
duplicates get a `-2`, etc. suffix. Slug matching is not case-sensitive (`utf8mb4_general_ci`), so
`/About` finds the slug `about`.

---

## 5. Playbook: converting a plain HTML template into a CMS page

Typical input: one template folder containing `index.html`, `about.html`, `css/`, `js/`, `images/`, fonts.
Output that the AI AGENT / user must produce:

```text
themes/view/<name>.ejs
themes/controller/<name>.controller.js        (optional, required when data/queries are needed)
public/assets/css/<name>.css                  (when the template ships its own CSS)
public/assets/js/<name>.js                    (when the template ships its own JS)
public/assets/img/<name>/...                  (template images)
+ 1 `pages` data row (slug, name, themes = <name>, status = 1, presence = 1)
```

### Step 0 - Inventory the template

1. Read every HTML file. Note: layout blocks (head, navbar, hero, section, footer), repeated
   components (cards, lists, testimonials), text the user will likely want to edit, images, links,
   forms, and inline scripts.
2. List the assets: local/CDN CSS, local/CDN JS, fonts, images. Watch for relative paths
   (`./css/style.css`, `../img/x.jpg`) and `url(...)` inside CSS.
3. Mark the dynamic parts:
   - menu -> `navigation` (built-in)
   - page title/description -> `page.name`, `page.metadataDescription`
   - news/post lists -> `posts` (built-in, posts owned by the page) or `context.post.all(...)`
   - editable section text -> `context.label(...)`
   - sidebar/banner/promo -> `context.widgets(...)`
   - other data (stats, categories, contact info) -> `context.db.query()` in the controller
4. Decide whether the template needs interactive JS (carousel, accordion, animation). Keep it in a
   separate `.js` file; never leave an inline `<script>` that contains `<%` or `</script>`.

### Step 1 - Pick the theme name and slug

- Theme name: lowercase, unique, `^[a-z0-9][a-z0-9_-]*$`, identical to the view file name and (when
  present) the controller. Examples: `about`, `company-profile`, `services`.
- Page slug: short, unique, not a reserved path (section 4.5). Examples: `about`, `profile`.
- Check for conflicts before writing:
  - files: `themes/view/<name>.ejs`, `themes/controller/<name>.controller.js`
  - page: `GET /api/v1/pages?search=<slug>` or `GET /<slug>`
- When the HTML is the site homepage, set `landingPage: 1` (only one page should carry
  `landingPage = 1`; other pages use `landingPage: 0`).

### Step 2 - Move the assets into `public/`

Path mapping:

| In the HTML template | New file location | URL in EJS |
| --- | --- | --- |
| `css/style.css` | `public/assets/css/<name>.css` | `/assets/css/<name>.css` |
| `js/main.js` | `public/assets/js/<name>.js` | `/assets/js/<name>.js` |
| `img/hero.jpg` | `public/assets/img/<name>/hero.jpg` | `/assets/img/<name>/hero.jpg` |
| `fonts/...` | `public/assets/fonts/...` | `/assets/fonts/...` |
| user upload (already there) | `public/upload/...` | `/upload/...` |

- Do not put assets inside `themes/view/` and do not overwrite `public/assets/style.css`.
- In CSS files, rewrite `url(../img/x.jpg)` to match the new CSS location (e.g. `../img/<name>/x.jpg`).
- `public/` is served at the root (`express.static('public')`), so `/assets/...` = `public/assets/...`.
- Caching: `/system` (`system/public/`; login-only except the public widget grid CSS `/system/styles/drag-and-drop.css`, other assets give guests `404`) is sent with `maxAge: 0`; every other file in `public/` (including your
  `/assets/css/<name>.css` and `/assets/js/<name>.js`) is sent with `Cache-Control: max-age=3600`
  (1 hour) + ETag (`server.js` lines 62-63). While iterating, the browser can keep using the old file
  for up to 1 hour; append a version query (`/assets/css/<name>.css?v=2`) or hard-reload (Ctrl+F5).
  The HTML view itself is never cached.
- Default/fallback images may use an already existing upload path (`/upload/photo.jpg`).

### Step 3 - Create the view `themes/view/<name>.ejs`

1. Copy the HTML template into `themes/view/<name>.ejs` (the file must sit directly in `themes/view/`).
2. Rewrite assets to absolute URLs `/assets/...`; for CDNs keep using https URLs and pin the version + SRI.
3. Choose the layout approach:
   - **Use the CMS layout** (recommended for content pages): `<%- include('partials/head') %>`,
     `<%- include('partials/navbar') %>`, `<%- include('partials/footer') %>`. The head already
     loads Bootstrap 5 + `/assets/style.css` + `/system/js/cms-editor.js` (its preview bridge part is
     the `postMessage` bridge that reports the current URL to the CMS when the page runs inside its
     `<iframe>`, and that forwards
     a click on the login-only `[data-mirrel-action="edit-widget"]` button (part of
     `widgets[].action`, so guests have no Edit button) as
     `{ type: 'mirrel9:open-widget-request', id }` so the CMS opens its widget modal); the navbar
     reads `navigation`, `currentPath`, `login`, `sessionUser`.
   - **Standalone template** (full design from the HTML): write your own `<head>`, keep `<title>`
     dynamic, link the template CSS (`/assets/css/<name>.css`) and JS (`/assets/js/<name>.js`, `defer`).
     Do not modify shared partials unless asked; when a standalone template needs the CMS menu, copy
     the CMS navbar markup or create a new partial `themes/view/partials/<name>-navbar.ejs`.
4. Replace the static text according to the data map (section 7), then wrap repeated parts in EJS loops.
5. Do not put queries/database logic in the view; read variables from locals/controller.
6. When an editor is needed, print the global `cmsFooter` variable before `</body>`:
   `<%- cmsFooter %>`. It comes from `res.locals.cmsFooter` (`server.js`, rendered once at startup
   from the internal `system/view/admin/partials/cms-footer.ejs`: Quill CDN CSS + widget CSS
   `/system/styles/quill-editor-custom.css` + Quill/Packery/Draggabilly CDN JS) and is `''` for
   guests, so no `if (login)` wrapper is needed - it works in any view (`themes/view/posts.ejs`,
   `themes/view/home.ejs`; `themes/view/pages.ejs` prints `<%- cmsFooter %>` too).
   `/system/js/cms-editor.js` IS in `cmsFooter` (login-only): it is printed by
   `cms-footer.ejs` (`defer`, `?v=<n>`), NOT by `themes/view/partials/head.ejs` anymore, so
   guests receive no editor script (the preview bridge runs for the logged-in website session
   inside the CMS `<iframe>`). The file MUST stays inside `system/public/js/`.
   Then return
   `return asLogin(dataReturn)` from the theme controller and fetch widget rows with
   `await context.getWidget('pagesWidgets')` (or pass rows through
   `asLoginWidgets(widgets, { login })`). The widget markup is internal:
   `system/view/admin/partials/quill-editor.ejs` for `content` and
   `system/view/admin/partials/contenteditable.ejs` for `title` + `h1`..`h6`,
   both rendered automatically by `asLogin` / `asLoginWidgets`; themes must not edit or include them and must not
   write `contenteditable`/`mirrel-data-json` markup in the view. **Print fields directly with `<%-` - do not add an `if (login)` branch around `content`, `title`, or `h1`..`h6`**: `asLogin` / `asLoginWidgets` already returns plain sanitized values for guests and editor markup when logged in, so the same output tag renders both cases. Example (`themes/view/pages.ejs`):

   ```ejs
   <div class="col-6 grid-item" data-id="<%= i.id %>">
     <div><%- i.title %></div>
     <h1><%- i.h1 %></h1>
   </div>
   ```

   The view prints `<%- post.content %>` / `<%- post[field] %>` (or `<%- widget[field] %>`) with no `if (login)` wrapper; only the `cms-footer` markup is login-gated (global `cmsFooter` variable from `res.locals.cmsFooter` in `server.js` - `''` for guests - printed with `<%- cmsFooter %>` in `posts.ejs` / `pages.ejs` / `home.ejs`). Each Quill holder has `data-mirrel-editor`,
   `data-mirrel-editor-field`, a unique random `id`, the initial field value (escaped by EJS) and
   `mirrel-data-json="{id, table, field}"`; each contenteditable holder has
   `data-mirrel-contenteditable`, `data-mirrel-editor-field`, a unique random `id`, the initial
   sanitized value, `mirrel-data-json="{id, table, field}"`, a
   `[data-mirrel-contenteditable-widget]` wrapper and `[data-inline-status]`, saved with Ctrl+S
   (no Quill simple toolbar). Many editors can share one page; the script matches each Quill
   editor's buttons (`data-quill-action`) and status (`data-quill-status`) inside its
   `[data-mirrel-editor-widget]` wrapper. Guests get the plain values.

   Widget drag & drop (`themes/view/pages.ejs`): the widget list is simple markup
   (same shape as `editor-test/drag-drop-bostrap.html`) - a Bootstrap
   `<div class="row grid">` container whose children are
   `<div class="col-6 grid-item" data-id="<%= i.id %>">` cards. Only when `login` is
   true each card also gets a `<span class="mirrel9-drag-handle">` badge (guests get no
   handle, so the grid stays a plain Bootstrap `.col-*` layout). The markup comes from
   the `action` property the system stamps on every widget row (`widgetActionRows` ->
   `widgetActionHtml(id)` in `system/helper/editor.js`, applied automatically by
   `context.widgets(...)` / `context.getWidget(...)` and `asLoginWidgets`; the theme
   controller writes nothing): the two handle spans plus the **Edit** button
   (`[data-mirrel-action="edit-widget"]`, `data-mirrel-widget-id="<id>"`,
   `data-mirrel-widget-data="{id:'<id>', table:'widget'}"` - the preview bridge of
   `cms-editor.js` turns its click into `mirrel9:open-widget-request`) when `login` is
   true, `''` otherwise; the view prints `<%- i.action %>` inside each `.grid-item`.
   The controller only does `const pagesWidgets = await context.getWidget('pagesWidgets');`.
   `cms-footer` (login only) loads
   Packery 3.0.0 + Draggabilly 3.0.0, `cms-editor.js` (`defer`) and
   `/system/styles/drag-and-drop.css`, and `cms-editor.js`
   treats the parent of every
   `.grid-item` that has a `.mirrel9-drag-handle` as a Packery grid (`itemSelector`/
   `columnWidth: '.grid-item'`, `gutter: 0` - spacing comes from the Bootstrap
   column padding plus `padding-bottom` in `/system/styles/drag-and-drop.css`; the file
   is still listed in `PUBLIC_SYSTEM_ASSETS`, but its `<link>` is only printed for
   logged-in requests). The grid carries
   `data-mirrel-widget-category="pagesWidgets"` (read as the save category, default
   `pagesWidgets`). On `dragItemPositioned` it collects
   `{ category, items: [{ id, sorting }] }` (`sorting` = 1-based visual index), emits it
   on `window.mirrelWidgetOrder`, logs to console and dispatches
   `mirrel:widget-order-change` on the grid, then saves it with
   `PUT /api/v1/widgets/sorting` (session cookie / Bearer, admin/editor). The endpoint
   runs `UPDATE widget SET sorting = CASE id ... WHERE category = ? AND id IN (...)`
   so only rows of that category change (`updateBy`/`updateDate` also updated); `422`
   for missing category/items, `id` < 1, duplicate `id`, or `sorting` outside 0-32767.
   `[data-mirrel-widget-status]` shows saving/saved/error.

   Add Widget (`themes/view/pages.ejs`): only when `login` is true the widget container
   (`[data-mirrel-widget-grid-scope]`) also renders
   `<div class="mirrel9-cms-widget-actions"><button type="button" class="mirrel9-btn-primary" data-mirrel-action="add-widget" data-mirrel-widget-category="pagesWidgets">Add pagesWidgets</button><span data-mirrel-widget-status role="status" aria-live="polite"></span></div>`
   (controller variable `pagesWidgetsAction`, built by the global helper
   `widgetAddActionHtml('pagesWidgets', login)` in `system/helper/editor.js` - registered as
   `global.widgetAddActionHtml` in `server.js`, also `context.widgetAddActionHtml(category)`
   with `login` read from `res.locals.login`; second argument may be an options object
   `{ login, label, pagesId }` where `label` replaces the button text and `pagesId` becomes
   `data-mirrel-pages-id`; returns `''` for guests so no `if (login)` branch is needed;
   printed with `<%- pagesWidgetsAction %>`; styled in `system/public/styles/drag-and-drop.css` -
   `.mirrel9-cms-widget-actions` flex bar, `.mirrel9-btn-primary` pill button with
   `:hover`/`:active`/`:focus-visible`/`:disabled` + `aria-busy` states, and the
   `[data-mirrel-widget-status]` muted pill that is hidden while empty). `cms-editor.js` handles it with one
   delegated document click listener: `POST /api/v1/widgets` with body `{ category }`
   (optional `data-mirrel-pages-id` on the button or scope container is sent as `pagesId`;
   omitted = global widget `pagesId NULL`) using the session cookie / Bearer auth, then
   `window.location.reload()` on success so the new card renders. Endpoint contract:
   `201 { success, message: 'Widget created successfully', data: <widget row> }`; `401` no auth,
   `403` other role, `422` invalid body or unknown `pagesId`. Defaults: `title` = `category`,
   `h1` = `title`, `h2`..`h6`/`img`/`href`/`content` empty, `sorting` 999, `status` 1,
   `publishedDate` now. See `system/router/api/widget.router.js`,
   `system/controller/api/widget.controller.js`, `system/validation/widget.validation.js`.

   Delete Widget (`themes/view/pages.ejs`): when `login` is true each widget card also
   renders `<span class="mirrel9-delete-handle" title="Delete widget" aria-label="Delete widget">Delete</span>`
   (part of the `action` property the system stamps on every widget row via
   `widgetActionHtml(id)` / `context.getWidget(...)` - together with the drag handle and
   the Edit button; `''` for guests, printed with `<%- i.action %>`).
   `cms-editor.js` handles it with one delegated document click listener: `window.confirm`
   first, then reads the id from the closest `.grid-item` (`data-mirrel-widget-id` or
   `data-id`) and sends `DELETE /api/v1/widgets/:id` using the session cookie; progress and
   errors show in `[data-mirrel-widget-status]` (the card/handle get `aria-busy` while the
   request runs) and the page reloads after a successful delete. Endpoint contract:
   `200 { success, message: 'Widget deleted successfully', data: null }`; `401` no auth, `403`
   other role, `404` `Widget not found`. Guests never see the handle (`widgets[].action`
   is `''` without a login session) and the script itself is only served on a login session, so
   the whole delete flow is login-session only.

### Step 4 - Create `themes/controller/<name>.controller.js`

Create it only when the view needs data beyond the built-in locals. Minimal pattern:

```js
/**
 * Theme controller for themes/view/<name>.ejs
 * locals  : built-in system variables (see section 4.1)
 * context : { req, res, params, query, db, label, post, widgets, models, helpers }
 */
module.exports = async function aboutController(locals, context) {
  const { title = 'Profile', page = null } = locals || {};

  // Editable text (auto-inserts a label row on first use)
  const heroTitle = await context.label('about_hero_title', 'About Us');

  // Cross-page post list / category filter
  let services = [];
  try {
    services = await context.post.all({ category: 'services', limit: 6 });
  } catch (error) {
    services = []; // keep the page rendered when the DB has a problem
  }

  // Global widgets + widgets of this page
  const sidebar = await context.widgets('about-sidebar', {
    pagesId: page ? page.id : null,
  });

  // Manual query (always use `?` parameter binding, never string concatenation)
  let totalPost = 0;
  try {
    const rows = await context.db.query(
      'SELECT COUNT(*) AS total FROM `post` WHERE `status` = 1 AND `pagesId` = ?',
      [page ? page.id : 0],
    );
    totalPost = Number(rows[0] ? rows[0].total : 0);
  } catch (error) {
    totalPost = 0;
  }

  return { title, heroTitle, services, sidebar, totalPost };
};
```

Controller rules:
- Always `async function (locals, context)` and `module.exports = ...`; return an object (returning
  only extra keys is fine because the result is merged into locals; a key with the same name
  overrides the built-in value, e.g. `title`).
- Do not return `undefined`/arrays; do not re-wrap `locals` with `{ ...locals }` (the merge is
  already done by the system).
- Manual queries (`context.db.query`) must use `try/catch` + fallback, because the built-in helpers
  (`label`, `post`, `widgets`) are already safe when the DB is down, while `db.query` throws.
- Do not query inside a loop; fetch once with `post.all` and process in JS.
- Keep label names stable and <= 50 characters, e.g. `<theme>_<section>_<field>`
  (`about_hero_title`, `profile_cta_text`).
- `node --check` only works for `.js` files (controllers/theme JS), not `.ejs` files; validate EJS
  views by test-rendering through `GET /<slug>?data=json` and `GET /<slug>`.

### Step 5 - Register the page in the `pages` table

Besides creating the view, the page needs a `pages` row (otherwise `GET /<slug>` = 404). See a full
API example in section 10. Minimum fields: `name`, `slug`, `themes = <name>`, `status = 1`,
`presence = 1`; add `metadataDescription`/`metadataKeywords`, `sorting`, `pagesId` (sub-pages),
and `landingPage = 1` when this page is the homepage.

### Step 6 - Verify

1. `node --check themes/controller/<name>.controller.js` (and your own JS files in `public/assets/js/`).
2. Start the server on an isolated port (do not disturb the dev server): `$env:PORT=3997; node server.js`.
3. Open / curl:
   - `GET /<slug>?data=json` -> check the local keys + custom controller variables (valid JSON).
   - `GET /<slug>` -> check the HTML, no 500 error, assets 200, menu & links correct.
   - `GET /?data=json` when the page is the landing page.
   - `GET /post` and `GET /post/<slug>` to make sure the built-in views are intact.
4. Check the server log: no `Tema "<name>" tidak tersedia` warning or controller require errors.
5. Stop the temporary server when finished.

### Step 7 - Report the result

Include in the final summary: files created/changed, theme name + slug, the endpoint where the page
is reachable, controller variables added, labels/widgets that were auto-inserted, and the
verification results (`node --check`, HTTP status, `?data=json`).

---

## 6. Turning HTML into EJS

### 6.1 EJS syntax used in this repo

| Need | Syntax | Notes |
| --- | --- | --- |
| Print data (escaped) | `<%= value %>` | default for all data, safe against XSS |
| Print raw HTML | `<%- html %>` | only for sanitized `post.content` / `include(...)` |
| Logic / loop / if | `<% if (x) { %> ... <% } %>` | JS blocks without output |
| Comment | `<%# comment %>` | never sent to the browser |
| Include partial | `<%- include('partials/head') %>` | path relative to `themes/view/` |
| Literal `<%` in text/script | `<%%` | outputs `<%` |
| View-local variable | `<% const x = ... %>` | allowed, but DB queries still belong in the controller |

Things that often trip you up when copy-pasting plain HTML:
- Text/scripts containing `<%` (e.g. another template engine) must be changed to `<%%` or removed.
- Never put `</script>` inside an embedded JS string; move the JS to a `.js` file.
- Do not use `<%= post.content %>` (the HTML would be escaped); use `<%- post.content %>` because
  `content` is sanitized by the API, or `<%= truncate(plainText(item.content), 150) %>` for a summary.
- Dynamic HTML attributes still need quotes: `href="<%= postHref(item) %>"`; for `target="_blank"`
  add `rel="noopener"`.
- When the template uses Bootstrap from `partials/head`, template classes may collide; use scoped/prefixed CSS or a separate CSS file.

### 6.2 Conversion example: static card -> post loop

Plain HTML:

```html
<section class="news">
  <h2>Latest News</h2>
  <div class="grid">
    <article class="card">
      <img src="img/news-1.jpg" alt="News 1">
      <h3><a href="/news/news-1">News Title 1</a></h3>
      <p>Summary of the first news item.</p>
    </article>
    <article class="card">
      <img src="img/news-2.jpg" alt="News 2">
      <h3><a href="/news/news-2">News Title 2</a></h3>
      <p>Summary of the second news item.</p>
    </article>
  </div>
</section>
```

EJS (using the built-in `posts` from `renderPage` = posts owned by this page; `limit` is set by
`?limit=` or the controller):

```ejs
<section class="news">
  <h2><%= heading || 'Latest News' %></h2>
  <div class="grid">
    <% (posts || []).forEach((item) => { %>
      <article class="card">
        <img src="<%= item.img || '/upload/photo.jpg' %>" alt="<%= item.title %>">
        <h3><a href="<%= postHref(item) %>"><%= item.title %></a></h3>
        <p><%= truncate(plainText(item.content), 150) %></p>
      </article>
    <% }) %>
  </div>
</section>
```

When the list must span pages / filter by category, fetch it in the controller:

```js
const services = await context.post.all({ category: 'services', limit: 6 });
// return { services };
```

then in the view: `<% (services || []).forEach((item) => { %> ... <% }) %>`.

### 6.3 Example: editable text via label (controller + view)

HTML: `<h1>About Us</h1><p>We have been building digital solutions since 2010.</p>`

Controller:

```js
const heroTitle = await context.label('about_hero_title', 'About Us');
const heroText = await context.label('about_hero_text', 'We have been building digital solutions since 2010.');
return { heroTitle, heroText };
```

View:

```ejs
<section class="hero">
  <h1><%= heroTitle %></h1>
  <p><%= heroText %></p>
</section>
```

After the first request, the `label` row (`name`, `content`) is auto-inserted so the user can change
the text through the `label` table without editing the EJS. Text that the controller does not return
cannot be used by the view; always destructure/return it under the same name.

### 6.4 Example: dynamic widget/item list

View:

```ejs
<% (sidebar || []).forEach((w) => { %>
  <aside class="widget">
    <h3><%= w.title %></h3>
    <p><%= truncate(plainText(w.content), 200) %></p>
    <% if (w.href) { %><a href="<%= w.href %>">Read more</a><% } %>
  </aside>
<% }) %>
```

### 6.5 Include partials & the Quill editor

- CMS partials: `partials/head`, `partials/navbar`, `partials/footer` (always relative to
  `themes/view/`). New partials for a custom theme should carry the
  theme prefix, e.g. `themes/view/partials/about-cta.ejs`, included with
  `<%- include('partials/about-cta') %>`.
- Quill widget: internal `system/view/admin/partials/quill-editor.ejs` (full toolbar, DO NOT edit
  or include it from a theme). It is rendered automatically by the global
  `asLogin(dataReturn)` (`system/helper/editor.js`) for `post.content` or by
  `asLoginWidgets(widgets, { login })` (or `await context.getWidget(category)` which packages
  fetch + `asLoginWidgets`) for `widget.content` when `login` is true. Each rendered
  holder gets a unique random id, its own `field` in `mirrel-data-json`, and
  `data-quill-placeholder` (`Write content...`), safe for many editors per page. `title` and
  `h1`..`h6` are not Quill widgets: `asLogin` / `asLoginWidgets` render them with
  `system/view/admin/partials/contenteditable.ejs` (inline contenteditable widget with
  `data-mirrel-contenteditable`, `data-mirrel-contenteditable-widget`, `mirrel-data-json` and
  `data-inline-status`) and `cms-editor.js` saves the focused field with Ctrl+S. The
  `mirrel-data-json` `table` is `posts` for post rows and `widgets` for widget rows.
- CMS footer: `system/view/admin/partials/cms-footer.ejs` is an internal system partial (do
  not edit it; see its folder `README.md`). Views that have editor widgets produced by
  `asLogin` (`[data-mirrel-editor]` for `post.content` and/or `[data-mirrel-contenteditable]` for
  title/h1..h6) that need `cms-editor.js` print the global `cmsFooter` variable before `</body>`:
  `<%- cmsFooter %>`.
  Only the `cms-footer` markup is login-gated, because the Quill assets are only needed for
  logged-in editors: `server.js` renders the partial once at startup into
  `res.locals.cmsFooter`, which is the markup when `login` is true and `''` for guests (global
  like `login`, so every view - `themes/view/posts.ejs`, `themes/view/home.ejs`, a custom theme -
  prints `<%- cmsFooter %>` with no `if (login)` wrapper and no `include()`).
  `themes/view/pages.ejs` prints the same global now (it used to wrap
  `<%- include('./../../system/view/admin/partials/cms-footer') %>` in `if (login)`).
  (`asLogin` / `asLoginWidgets` replace the editor fields only when `login = true`; see
  `themes/controller/posts.controller.js` / `themes/controller/pages.controller.js`). The field
  output itself (`<%- post[field] %>`, `<%- widget[field] %>`, `<%- post.content %>`) never needs
  an `if (login)` branch. It holds the pinned `quill.snow.css`/`quill.js`
  CDN tags (SRI), the widget CSS `/system/styles/quill-editor-custom.css` (styles for
  `.editor-widget`, `.editor-shell`, `.editor-actions`, `.editor-status`, `.editor-output` of
  `quill-editor.ejs` and `.post-inline-widget`, `.post-inline-editor`, `.post-inline-status` of
  `contenteditable.ejs`; do not duplicate them in `public/assets/style.css`). The widget grid CSS
  `/system/styles/drag-and-drop.css` (styles for the `.row.grid` / `.grid-item` /
  `.mirrel9-drag-handle` markup of `themes/view/pages.ejs`) is linked from the login-only
  `system/view/admin/partials/cms-footer.ejs` (`cmsFooter`), and so is the script
  `/system/js/cms-editor.js` (`defer`, `?v=<n>`; never from `themes/view/partials/head.ejs`
  anymore): its first part is the preview bridge (active for the logged-in session inside the CMS
  `<iframe>`), the editor parts stop by themselves when no editor markup is present. Public pages
  without an editor do not need the `cmsFooter` include; guests get no editor tag at all.
  `cms-editor.js` initializes every `[data-mirrel-editor]` holder with `TOOLBAR_FULL` and every
  `[data-mirrel-contenteditable]` element as an inline field; Ctrl+S saves the active field
  through `PUT /api/v1/cms/posts/:id`. Quill's placeholder is read from the holder's
  `data-quill-placeholder` attribute. Pasting an image into Quill (screenshot, "Copy image", or
  HTML with `data:`/`blob:` images) uploads it to `POST /api/v1/uploads/clipboard` (the editor
  sends `tableName=post`/`widget`, `tableField=content`, `tableId` = record id from `mirrel-data-json`, and the
  server records the upload in the `clipboard` table) and inserts the returned relative
  `/upload/clipboard/<uuid>.<ext>` URL, which `cleanHtml()` keeps when the post is saved (details
  in `public/upload/clipboard/README.md`).

---

## 7. Mapping HTML components to CMS data

| HTML template part | Data source | How to use it in EJS |
| --- | --- | --- |
| Menu/navbar | `navigation` (tree of active `pages` with presence) | loop nodes + `children`; skip `landingPage === 1` like `partials/navbar.ejs` |
| Brand/logo link | brand -> `/` | static |
| `<title>` | `title` (default `page.name`) | `<title><%= title %></title>` or `partials/head` |
| Meta description/keywords | `page.metadataDescription`, `page.metadataKeywords`, `page.metadataImage` | see section 8.2 |
| Page heading & breadcrumb | `page.name`, `breadcrumb` | full example in `themes/view/pages.ejs` |
| Sub-pages | `children` | loop, link `pageHref(item)` |
| Posts owned by the page | `posts`, `pagination` | loop cards, link `postHref(item)`; pagination `?page=` |
| Posts across pages/categories | `context.post.all({ category, limit })` | return `services`/`news`, loop in the view |
| One selected post | `context.post('post-slug')` | return `post`, show `post.title`, `post.content` |
| Editable section text | `context.label('<theme>_<section>_<field>', 'default text')` | return a string, print with `<%= %>` |
| Sidebar/banner/promo/widget | `context.widgets('<category>', { pagesId })` | loop the widget array |
| Stats/numbers/categories/agenda | manual query `context.db.query(...)` + `try/catch` | return an array/number |
| Footer | `year`, `appName` | `&copy; <%= year %> <%= appName %>` |
| Login status | `login` (Boolean), `sessionUser`, `cmsUrl` | the theme views have no Sign in / Sign out controls: login and logout live in the Angular CMS (`<CMS_URL>/login`, `<CMS_URL>/logout`); use `login` only when a view must know the login state (e.g. editor widgets) |
| Login form | no EJS form: `GET /login` redirects to `<CMS_URL>/login` (Angular CMS login); the CMS stores the website session via `POST /api/v1/auth/session` | do not build a login/logout form or `/login` link in a theme |
| Other forms (contact, registration, etc.) | no generic endpoint in the theme layer | use an external service or ask the `system/` owner to add an API endpoint |
| Link to a post | `postHref(post)` | never hardcode `/<page>/<slug>` |
| Link to a page | `pageHref(page)` | respects custom `href` and the landing page |

Note: the built-in `posts` from `renderPage` is already filtered by `pagesId = page.id` and
`status = 1`; use `post.all` only when you need data outside this page (e.g. a specific category,
latest posts across pages, or a custom `limit`).

---

## 8. Assets, meta, CSS, and forms

### 8.1 Asset & CSS rules

- `public/` is served at the root: `/assets/css/<name>.css`, `/assets/js/<name>.js`,
  `/assets/img/<name>/...`, `/assets/fonts/...`, `/upload/...`.
- The CMS layout (`partials/head`) already loads Bootstrap 5.3.9 (jsDelivr CDN, pinned + SRI) and
  `/assets/style.css`. Load the theme CSS **after** those links so it can override them:
  ```html
  <link rel="stylesheet" href="/assets/css/<name>.css">
  ```
- For a standalone template without `partials/head`, write your own `<meta charset>`, viewport,
  `<title>`, meta description, and the template CSS/JS links. Do not copy the Bootstrap tags when the
  template ships its own CSS (to avoid collisions).
- Theme JS: store it in `public/assets/js/<name>.js`, load it with `defer`
  (`<script src="/assets/js/<name>.js" defer></script>`). Move every inline `<script>` / inline
  `DOMContentLoaded` block into this file. Do not use inline event attributes (`onclick="..."`).
- External CDNs (fonts, icons, sliders) are allowed because CSP is disabled, but pin the version and,
  when available, provide `integrity` + `crossorigin` like the repo examples.
- Do not put CSS/JS/image files in `themes/view/` and do not delete default assets used by the
  built-in views (`public/assets/style.css`, `system/public/**`, `public/upload/photo.jpg`).
- Login-only system assets live in `system/public/` and are served at `/system/...`; guests get `404`,
  except the public files listed in `PUBLIC_SYSTEM_ASSETS` in `server.js`: the widget grid CSS
  `/system/styles/drag-and-drop.css` and `/system/js/cms-editor.js`. Since the `cms-footer.ejs`
  revision both are loaded ONLY from the login-only `cms-footer` markup (`cmsFooter`): their
  `<script>`/`<link>` tags are no longer in `themes/view/partials/head.ejs` (nor `/env.js`), so guest
  pages never request them. `/system/js/cms-editor.js` MUST stays inside `system/public/js/`
  (system folder) and must not move to `public/` or `head.ejs`.
- Static caching (`server.js`): `/system` uses `maxAge: 0`, everything else under `public/` uses
  `maxAge: '1h'`. An edited theme CSS/JS file can therefore look "unchanged" for up to an hour in the
  browser; add `?v=<n>` to the asset URL while developing or hard-reload (Ctrl+F5). Do not add a
  version query to hide a wrong path - fix the path instead.

### 8.2 Meta title/description for custom pages

`partials/head.ejs` currently uses `title` and a static meta description. When a custom page needs
dynamic meta (`page.metadataDescription`, `page.metadataKeywords`, `page.metadataImage`), pick one:

1. **Standalone template**: write your own `<head>` in the view and use
   `<%= page && page.metadataDescription ? page.metadataDescription : 'default description' %>`.
2. **Keep using `partials/head`**: carefully edit `themes/view/partials/head.ejs` so it uses a
   fallback (`page && page.metadataDescription ? ... : '...'`) and make sure all built-in views stay
   safe because `page` is not always defined (the `/post` page). A partial change affects every page.

### 8.3 Forms and user actions

- Website login/logout is already available: `GET /login` (redirect to `<CMS_URL>/login`) and
  `POST /logout` (clears the website session, then redirects to `<CMS_URL>/logout`); the login form
  itself is the Angular CMS screen (`CMS_URL`), which calls `POST /api/v1/auth/session` after
  `POST /api/v1/auth/login` to create the website session. Do not build a new login form with a
  different endpoint.
- The public API `/api/v1/...` can be called from theme JS (e.g. `POST /api/v1/auth/register`,
  `GET /api/v1/posts`) using `fetch`; send JSON and read the
  `{ success, message, data, meta }` shape.
- The Quill editor in `themes/view/posts.ejs` uses the global CMS REST API
  `GET/PUT /api/v1/cms/:table/:id` (tables `posts`, `widgets`, `labels`). This endpoint accepts the
  website session cookie (`mirrel9.sid`) or a Bearer token with role `admin`/`editor`; `PUT` updates the column
  named by body `field` (default `content`; `post` and `widget` accept `content`, `title`,
  `h1`..`h6`; `label` only `content`) after `cleanHtml()`. The target record is read from the
  `mirrel-data-json="{id: '...',table: 'posts',field: '...'}"` attribute on the
  `[data-mirrel-editor]` holder (id is unique/random per editor; buttons are
  `[data-quill-action="save|reset"]` inside the same `[data-mirrel-editor-widget]`). The editor's
  **Save** button (`[data-quill-action="save"]`, legacy `#quill-save`) is also bound to the
  `Ctrl+S` (Windows/Linux) / `Cmd+S` (macOS) shortcut for the active editor, preventing the
  browser's built-in save dialog.
- Clipboard image upload (built into `cms-editor.js`, no theme code needed):
  `POST /api/v1/uploads/clipboard` with `multipart/form-data` fields `image` (one PNG/JPEG/GIF/WebP,
  max 5 MB, verified by magic bytes), `tableName` (`post`/`posts` or `widget`/`widgets`), `tableField` (`content`) and
  `tableId` (`post.id`; the post must exist). It accepts the website session cookie (`mirrel9.sid`) or a Bearer
  token with role `admin`/`editor`, inserts a `clipboard` row (`tableName='post'`,
  `tableField='content'`, `tableId=post.id`, `fileName='<uuid>.<ext>'`, `presence=1`,
  `inputBy`/`updateBy` = uploader id) and
  answers `201` with `data: { id, url, filename, mime, size }` where `id` is the clipboard row id
  and `url` is `/upload/clipboard/<uuid>.<ext>` (served from `public/upload/clipboard/`). `400`
  invalid field/type, `401` no auth, `403` other role, `413` over 5 MB, `422` invalid
  `tableName`/`tableField`/`tableId` or unknown post. See `public/upload/clipboard/README.md`.
- Contact forms/newsletters that need storage require a new endpoint; the theme layer cannot add one
  without editing `system/`. For a quick solution point the form action at an external service
  (Formspree, etc.) or coordinate with the core code owner.

### 8.4 Saved HTML allowlist (`cleanHtml` / `cleanText`)

`system/helper/sanitize.js` is the single source of truth. Anything not listed in this table is
**removed** (not escaped) the moment content is saved through the API or the Quill editor, so build
layout markup in EJS instead of storing it in a post/widget/label.

| Rule | Value |
| --- | --- |
| Tags kept by `cleanHtml()` | `p`, `br`, `strong`, `b`, `em`, `i`, `u`, `s`, `blockquote`, `h1`..`h6`, `ul`, `ol`, `li`, `a`, `img`, `figure`, `figcaption`, `code`, `pre`, `hr`, `table`, `thead`, `tbody`, `tr`, `th`, `td` |
| Attributes kept | `a`: `href`, `title`, `target`, `rel`; `img`: `src`, `alt`, `title`, `width`, `height`; `code`: `class` |
| URL schemes | `http`, `https`, `mailto` only (`javascript:` and `data:` are dropped; relative URLs such as `/upload/clipboard/<uuid>.<ext>` or `/assets/...` are kept) |
| Forced transform | every `<a>` is rewritten with `rel="noopener noreferrer"` |
| Removed (tag stripped, inner text kept) | `div`, `span`, `section`, `article`, `header`, `footer`, `nav`, `main`, `aside`, `iframe`, `video`, `audio`, `picture`, `source`, `svg`, `form`, `input`, `textarea`, `button`, `select`, `label`; plus every `style`, `id`, `class` (except on `code`) and `data-*` attribute |
| Removed with their text | `script`, `style` (sanitize-html's built-in non-text tags) |
| `cleanText()` | strips every tag and attribute; used for `post.title`, `h1`..`h6`, `img`, `category`, search terms. The EJS global `plainText` is the same function |

Practical consequences for theme authors:

- Do not store layout wrappers in `post.content`/`widget.content`. `<div class="card">...</div>`
  becomes `...` (the wrapper is gone, the text stays), and `<iframe>`/`<video>` embeds vanish
  completely. Render the wrapper in the EJS view and print `post.content` inside it.
- `<img>` keeps `src`, `alt`, `title`, `width`, `height` but no `class`, so style content images with
  a descendant selector such as `.post-body img { ... }`.
- Pasted editor images are uploaded to `/api/v1/uploads/clipboard` and stored as
  `<img src="/upload/clipboard/<uuid>.<ext>">` (plus one `clipboard` row for `post`/`content`/
  `post.id`), so they survive `cleanHtml()`. A `data:` image URL
  (for example hand-written base64 HTML) is dropped on save - upload the file instead.
- `class` is only preserved on `<code>`, so language classes for highlighters survive; style anything
  else structurally in CSS.
- `post.content` from the API is already `cleanHtml()`-filtered, which is why `<%- post.content %>` is
  allowed. HTML that the controller builds from other data is **not** filtered: pass it through
  `context.helpers.sanitize.cleanHtml()` before printing it with `<%- %>` (or only ever use `<%= %>`).

---

## 9. Security, performance, and quality

**Security**
- All data output uses `<%= %>` (auto-escape). Only `post.content`/`widget.content` that the API has
  already sanitized, editable fields rendered by `asLogin` / `asLoginWidgets` (internal widget
  markup for `content`, `title`, `h1`..`h6` when `login = true`; sanitized original values when
  `login = false`), or trusted static HTML may use `<%- %>`. Print those fields directly with `<%-`
  - no `if (login)` branch is needed because the helper chooses plain values or editor markup. The
  exact tags/attributes `cleanHtml()` keeps are listed in section 8.4.
- Never put raw user input/query strings into `<%- %>`, unquoted attributes, or `res.send` inside a
  theme controller. Example: `?search=<script>` is simply rendered with `<%= %>`.
- Manual SQL must use `?` parameter binding: `db.query('... WHERE id = ?', [id])`. Never concatenate
  strings coming from `req.query`/`req.params`.
- Do not leak database errors into HTML; catch the error and use a fallback (empty array/0).
- Do not add `console.log` calls containing sensitive data; log just enough while debugging.
- `target="_blank"` always goes together with `rel="noopener"`.

**Performance**
- Do not query inside loops (`forEach` + `await`). Fetch once (`post.all`, `label.all`, `db.query`
  with `IN (?)` or a JOIN), then process in JS.
- Cap `limit` (e.g. 6-20) and select only the columns you use in manual queries.
- Avoid calling auto-insert helpers (`label`, `post`, `widgets`) with names that change on every
  request; key names must be static.
- Compress template images / use reasonable dimensions; use `public/upload` for dynamic uploads
  (pasted editor images go to `public/upload/clipboard/` through `POST /api/v1/uploads/clipboard`).

**Quality**
- Preserve the template's semantic HTML structure (ordered headings, `alt`, form labels, aria).
- Do not change views/partials owned by other features; changes to `partials/head.ejs`,
  `partials/navbar.ejs`, `partials/footer.ejs` affect every page.
- Do not change `system/**` to "patch" the appearance; all presentation lives in `themes/view/**`.
- Controller code follows the repo style: 2 spaces, `const`, `async/await`, comments in English,
  no new dependencies (use the existing helpers).

---

## 10. Registering pages and content through the REST API

Prerequisites: the server is running (e.g. `http://localhost:3000`) and the database is set up
(`npm run db:setup` or the `/install` wizard). Demo accounts created by setup: `admin@mirrel9.local` /
`Admin#12345` (admin role) and `editor@mirrel9.local` / `Editor#12345`.

### 10.1 Log in and get an admin token

```bash
curl -X POST http://localhost:3000/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"admin@mirrel9.local\",\"password\":\"Admin#12345\"}"
# response: { "success": true, "message": "Login successful",
#             "data": { "token": "<TOKEN>", "tokenType": "Bearer", "user": {...} } }
```

`"Login successful"` is the literal `message` the API returns (API responses are English).

### 10.2 Create a custom page (`POST /api/v1/pages`)

Relevant fields: `name` (required), `slug`, `url`, `themes`, `metadataDescription`,
`metadataKeywords`, `metadataImage`, `landingPage`, `status`, `presence`, `pagesId`, `sorting`,
`href`, `hrefTargetBlank`, `ilock`, `post`. An empty `slug` is generated automatically from `name`;
`themes` must equal the view file name.

```bash
curl -X POST http://localhost:3000/api/v1/pages \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <TOKEN>" \
  -d "{\"name\":\"About Us\",\"slug\":\"about\",\"themes\":\"about\",\"metadataDescription\":\"Company profile and vision\",\"metadataKeywords\":\"about,profile,company\",\"status\":1,\"presence\":1,\"sorting\":2}"
```

To make it the custom homepage: send `"landingPage": 1` (and make sure the old page that had
`landingPage = 1` is changed to `0` if needed through `PUT /api/v1/pages/:id`). A new page shows up in
the navbar automatically when `status = 1` and `presence = 1` (ordered by `sorting` then `id`);
sub-pages use `pagesId = <parent id>`.

### 10.3 Create content that shows on the page (`POST /api/v1/posts`)

```bash
curl -X POST http://localhost:3000/api/v1/posts \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <TOKEN>" \
  -d "{\"title\":\"Consulting Service\",\"category\":\"services\",\"pagesId\":10,\"content\":\"<p>Service details</p>\",\"status\":1,\"sorting\":1}"
```

`pagesId` = the custom page `id`; `content` is cleaned by `sanitize-html` when saved. This post is
what `posts` receives in `renderPage` (and it can be fetched again through `context.post.all(...)`).

### 10.4 Updating page data

- `PUT /api/v1/pages/:id` (partial; e.g. change `themes` or `landingPage`) - needs an admin/editor token.
- `DELETE /api/v1/pages/:id` is a **soft delete**: the row is kept, `presence` becomes `0` and `slug`
  becomes `delete-<id>-<YYYYMMDDHHmmss>` (the page is gone from the website, navigation and public
  list, and the original slug is free again). It answers `409` (nothing changed) when the page still
  has sub-pages or posts; move/delete the posts first. A page with `ilock = 1` cannot be
  changed/deleted (`423`) unless you send `{"ilock":0}`. Restore a deleted row with
  `PUT /api/v1/pages/:id {"presence":1,"slug":"<slug baru>"}`.
- To change only the HTML content (no other fields), use `PUT /api/v1/cms/:table/:id` with body
  `{"content":"<p>...</p>"}` (optionally `{"field":"title"}` for `post` `title`/`h1`..`h6`); `table`
  may be `posts`, `widgets`, or `labels`. This endpoint accepts the website login session cookie
  (`mirrel9.sid`, created by the CMS via `POST /api/v1/auth/session`) as well as a Bearer token
  with role admin/editor.
- Alternative: edit the `pages`/`label`/`widget` tables directly with a DB tool (phpMyAdmin/MySQL
  client) when needed, but the API is safer because of slug/URL validation and sanitization.

### 10.5 Check the page

```bash
curl "http://localhost:3000/api/v1/pages?search=about"
curl -i "http://localhost:3000/about?data=json"
curl -i "http://localhost:3000/about"
```

In PowerShell use `curl.exe` (not the `curl` alias -> `Invoke-WebRequest`) or
`Invoke-RestMethod -Method Post -Uri ... -ContentType 'application/json' -Body '...'`.

---

## 11. Mandatory verification before finishing (no test suite)

Prerequisite: Node.js >= 22.12.0 (verified with v24.24.0; details in `agent-server.md` section 2).

Run from `server/` in PowerShell:

```powershell
# 1. Syntax-check the controller and theme JS (never run node --check on .ejs files)
node --check themes\controller\<name>.controller.js
node --check public\assets\js\<name>.js

# 2. Start a temporary server on another port so you do not disturb the dev server
$env:PORT = 3997
node server.js
# (separate terminal / background; stop it when done)

# 3. Smoke-test the custom page and the built-in pages
curl.exe -s -o NUL -w "%{http_code}" http://localhost:3997/<slug>
curl.exe -s http://localhost:3997/<slug>?data=json
curl.exe -s -o NUL -w "%{http_code}" http://localhost:3997/post
curl.exe -s -o NUL -w "%{http_code}" http://localhost:3997/
```

Done criteria:
- `node --check` exit code 0 for every JS file created/changed.
- `GET /<slug>` -> `200`; `?data=json` -> valid JSON containing the built-in locals + controller variables.
- Assets referenced by the view (`/assets/...`) -> `200` (check with curl/browser; a wrong path = 404).
- Server log is clean: no `Tema "<name>" tidak tersedia` warning and no controller require errors.
- Built-in pages (`/`, `/post`, `/post/<slug>`) still return `200` / are not broken.
- No files under `system/**` or `server.js` changed; no asset files inside `themes/view/`.
- When the page is the landing page: `/` renders the custom view (check that `?data=json` shows `theme: "<name>"`).
- When sample data was created: `GET /api/v1/pages?search=<slug>` shows the right row.

Stop the temporary server when finished (Ctrl+C or `Stop-Process`), then restore `$env:PORT` if needed.

---

## 12. Troubleshooting

| Symptom | Common cause | Solution |
| --- | --- | --- |
| `GET /<slug>` -> 404 | No `pages` row with that `slug` yet, or `status`/`presence` != 1 | Create/update the page via the API; make sure `status: 1`, `presence: 1` |
| Page renders but uses the `pages.ejs` layout, log says `Tema "<name>" tidak tersedia` | The file `themes/view/<name>.ejs` is missing, the name in `pages.themes` differs/typo, or the name contains unsafe characters | Match `pages.themes` with the file name without `.ejs`; the name must match `^[a-z0-9][a-z0-9_-]*$` |
| Custom variable undefined in the view | Controller not found (file name differs from the view), return value is not an object, or the key is not returned | Make sure `themes/controller/<name>.controller.js` matches the view name, `module.exports = async (locals, context) => ({ key })`; check `/slug?data=json` |
| 500 error while rendering | EJS syntax error (unclosed tag), undefined variable, wrong partial include path | Read the stack trace in the terminal; check loops/ifs, use `typeof var !== 'undefined'` if needed, include paths are relative to `themes/view/` |
| Assets 404 | File not in `public/` yet or the path is not absolute | Make sure the file is in `public/assets/...` and the URL is `/assets/...`; no relative `../` paths in URLs |
| Template CSS/JS not working | Inline script contains `<%`/`</script>`, or the JS loads before the DOM exists | Move it to `public/assets/js/<name>.js` + `defer`; escape literal `<%` as `<%%` |
| `label` not changing / length error | `label.name` > 50 characters (VARCHAR 50) or the key name changes per request | Use a short stable name, e.g. `about_hero_title` |
| Post/widget not showing | Wrong `category`/`pagesId` filter, post status != 1, or the `post.all` result is not returned | Check `?data=json`; query `GET /api/v1/posts?pagesId=<id>&status=all`; make sure the returned key is used by the view |
| `POST /api/v1/pages` 401/403 | Token not sent/expired or the role is not admin/editor | Log in again; send the `Authorization: Bearer <TOKEN>` header |
| `POST /api/v1/pages` 422 | Empty `name`, invalid `slug`/`url`, `themes` > 250 characters, `pagesId` missing | Fix the payload according to the error message |
| Page slug cannot be opened | A reserved slug is used (`post`, `login`, `api`, `assets`, `upload`, `admin`, `system`, `p`, `logout`, `install`) | Change the page slug, e.g. `about-us` |
| Theme controller not reloading | `NODE_ENV=production` | Restart the server (production mode does not reload per request) |
| Editing `partials/*` breaks other pages | Partials are used by every view and the variables may not exist on other routes | Add a `typeof x !== 'undefined'` check or create a theme-specific partial |
| `npm install` / `node server.js` warns `EBADENGINE` or fails | Node.js < 22.12.0; the installed `sanitize-html` 2.18.2 requires `>= 22.12.0` (`package.json` has no `engines` field, so npm only warns) | upgrade to Node 22.12+ (22 LTS / 24 LTS); check `node -v` |
| Theme CSS/JS edits are not visible in the browser | `public/` files are cached 1 hour (`maxAge: '1h'`; only `/system` is `maxAge: 0`) | hard reload (Ctrl+F5) or append `?v=<n>` to the asset URL in the view |
| Saved post/widget content lost `div`/`class`/`iframe` markup | `cleanHtml()` strips anything outside its allowlist when content is saved (`system/helper/sanitize.js`) | keep wrappers/embeds in the EJS view; see section 8.4 |

---

## 13. Automated contract for other AI AGENTS

This section can be used directly as instructions when asking an AI AGENT to install a plain HTML template.

### 13.1 Required input

- The HTML template folder/files along with assets (CSS, JS, images, fonts).
- The desired theme name (or let the AI pick from the HTML file name, lowercase, safe).
- For each page: `name`, `slug` (optional, default is slugify of name), `themes` (= theme name),
  whether it is the landing page (`landingPage: 1`), whether it shows in the menu (`presence: 1`), and
  the parent (`pagesId`) when it is a sub-page.
- Credentials/permission to register pages (admin/editor token) or instructions for the AI to only
  prepare the files + a curl payload ready for the user to run.

### 13.2 Work order to follow

1. Inventory the HTML + assets; decide static vs dynamic parts (section 5 step 0).
2. Pick the theme name/slug; check conflicts in files and in the `pages` data (step 1).
3. Copy assets to `public/assets/{css,js,img,fonts}/<name>/...`; rewrite paths in HTML/CSS (step 2).
4. Create `themes/view/<name>.ejs`; choose the CMS layout or a standalone layout; convert
   loops/ifs/escaping; do not leave fake placeholder text such as `Lorem ipsum` when the template
   has real text - use the original text as the label fallback (step 3, sections 6-7).
5. Create `themes/controller/<name>.controller.js` only for dynamic data; return an object; wrap
   manual queries in `try/catch`; short stable label keys; no queries inside loops (step 4).
6. Register the page via the API (or prepare the curl command) with `themes = <name>`, `status: 1`,
   `presence: 1`, and the right `slug` (step 5, section 10).
7. Verify `node --check`, boot on an isolated port, `?data=json`, `GET /<slug>`, and the built-in
   pages (step 6, section 11).
8. Report the created files, the created `pages` data, controller variables, auto-inserted
   labels/widgets, and the verification results (step 7).

### 13.3 Idempotency & safety rules

- Do not overwrite existing `themes/view/<name>.ejs`, `themes/controller/<name>.controller.js`, or
  asset files without confirmation; on a conflict, report it and pick a new name (e.g. `<name>-v2`).
- Do not edit `system/**`, `server.js`, `themes/view/partials/*`, or `public/assets/style.css`
  unless the user explicitly asks.
- Do not delete or move files unrelated to the template being installed.
- Do not write credentials/tokens into repo files; tokens are only used in session commands.
- When the database is unavailable, still finish the view/controller files and the registration
  payload; explain that the page will 404 until the `pages` row is created.
- When the template needs a feature that is not supported (custom POST form, file upload, comments),
  stop that part and report the limitation; do not add code to `system/`.

### 13.4 Final report template

```text
Custom page installed:
- Theme/view  : themes/view/<name>.ejs
- Controller  : themes/controller/<name>.controller.js (variables: heroTitle, services, sidebar)
- Assets      : public/assets/css/<name>.css, public/assets/js/<name>.js, public/assets/img/<name>/*
- Page        : pages slug=<slug>, themes=<name>, landingPage=0, status=1, presence=1 (id=<id>)
- URL         : http://localhost:3000/<slug>
- Verification: node --check OK; GET /<slug> 200; /<slug>?data=json OK; /post 200
- Notes       : auto-inserted labels: about_hero_title, about_hero_text
```

### 13.5 Ready-to-use prompt

```text
Install the plain HTML template in <template-folder> into the MIRREL 9 CMS following
AI-AGENT/agent-cms.md and AI-AGENT/folder.md.
- Do not edit system/** or server.js.
- Create themes/view/<name>.ejs + themes/controller/<name>.controller.js when needed.
- Move CSS/JS/images to public/assets/... and use absolute URLs.
- Register the page slug=<slug>, name=<name>, themes=<name>, status=1, presence=1
  (landingPage=<0/1>) using the /api/v1/pages API (token: <TOKEN>).
- Verify node --check, GET /<slug>, /<slug>?data=json, and /post.
- Report the files, data, and verification results.
```

---

## 14. Quick reference

| Need | Location / command |
| --- | --- |
| Custom page view | `themes/view/<name>.ejs` |
| Custom page controller | `themes/controller/<name>.controller.js` |
| Shared partials | `themes/view/partials/{head,navbar,footer}.ejs` |
| Site CSS | `public/assets/style.css` (do not overwrite it for a new theme; use `/assets/css/<name>.css`) |
| Theme JS/assets | `public/assets/js/<name>.js`, `public/assets/img/<name>/...` |
| Upload files | `public/upload/...` -> `/upload/...` |
| Error views | `themes/view/error/404.ejs`, `themes/view/error/500.ejs` |
| Auth routes | `GET /login` -> 302 `<CMS_URL>/login`, `POST /logout` -> 302 `<CMS_URL>/logout` (`system/router/web/auth.router.js`) |
| Page endpoints | `POST /api/v1/pages`, `GET /api/v1/pages`, `PUT /api/v1/pages/:id` |
| Post endpoints | `POST /api/v1/posts`, `GET /api/v1/posts`, `GET /api/v1/pages/:id/posts` |
| Debug locals | `GET /<slug>?data=json`, `GET /?data=json`, `GET /post?data=json` |
| Controller syntax check | `node --check themes/controller/<name>.controller.js` |
| Alternative server port | `$env:PORT = 3997; node server.js` |
| Label helper | `context.label(name, fallback)`, `context.label.row(name)`, `context.label.all()` |
| Post helper | `context.post(key, options)`, `context.post.all(options)` |
| Widget helper | `context.widgets(category, { status, pagesId })` |
| Manual query | `const rows = await context.db.query(sql, params)` (wrap in `try/catch`) |
| Global EJS formatters | `formatDate`, `truncate`, `plainText`, `pageHref`, `postHref`, `year`, `currentPath`, `apiUrl`, `cmsUrl`, `login`, `cmsFooter`, `sessionUser` |
| Folder rules | `AI-AGENT/folder.md` |
| System handbook | `AI-AGENT/agent-server.md` |
