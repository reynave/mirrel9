# Theme views (`themes/view`)

Website markup (EJS) owned by the site/theme developer. **Editable** — this folder is the
theme layer, outside `system/**`. Every public URL is rendered by
`system/controller/web/web.controller.js`, which prepares the built-in locals, runs the
matching theme controller (`themes/controller/<view>.controller.js`), then renders a view
from this folder.

Read this file first, then open `themes/controller/<view>.controller.js` for the example that
belongs to a view.

## Files

| File | Rendered by | Locals shape |
| --- | --- | --- |
| `home.ejs` | `landing` fallback (no landing page / DB down) or `renderPage` when `pages.themes = home` | fallback (4 keys) or page shape |
| `pages.ejs` | `renderPage` — default for `/<slug>`; also `themes` empty, `default`, or missing/unsafe theme file | page shape |
| `posts.ejs` | `postList` (`/post`), `postDetail` (`/post/:slug`), `postDetailByPage` (`/<pageSlug>/<postSlug>`) | post shape (list + detail from one shape) |
| `about.ejs` | example custom view (`pages.themes = about`) | page shape |
| `partials/` | `<%- include('partials/<name>') %>` — `head`, `navbar`, `footer` | reads `title`, `navigation`, `currentPath`, `year` |
| `error/` | `system/middleware/error.middleware.js` — `404.ejs`, `500.ejs` | error locals |
| `README.md` | — | this file |

## How data reaches a view (inheritance)

```text
GET /<slug>
  web.controller.pageDetail -> renderPage(page)        (system/controller/web/web.controller.js)
    locals = { title, page, theme, databaseError, navigation, posts,
               breadcrumb, children, pagination }      <- built-in, from the database
      -> applyThemeController(view, locals, buildThemeContext(req, res))
           themes/controller/<view>.controller.js      (optional; same name as the view)
             async (locals, context) => ({ ...extra }) // arg 1 = built-in locals ("inherited")
      -> { ...locals, ...extra }                       // shallow merge: same key overrides
    -> ?data=json ? res.json(viewLocals) : res.render(view, viewLocals)
```

Key points:

- The theme controller **inherits** the built-in locals: its return only needs new or
  overridden keys, the rest survive through the merge (`system/helper/theme.js`).
- No controller file, a non-function export, or a return that is not a plain object ->
  the view still renders with the built-in locals (`array`/`null` are ignored).
- View name = `pages.themes` normalized (`trim().toLowerCase()`, safe name
  `^[a-z0-9][a-z0-9_-]*$`, file `themes/view/<name>.ejs`). Unsafe/missing -> `pages.ejs`
  + warning. The same name selects the theme controller.
- `GET /api/v1/themes` (admin/editor, Bearer or session) returns the same top-level view names
  in alphabetical order without `.ejs` (`["about","home","pages","posts"]`); it backs the CMS
  Themes select. Subfolders (`partials/`, `error/`) and names that fail the safe-name
  rule (e.g. `posts copy.ejs`) are not listed, so only add a top-level `<name>.ejs` file when a
  new selectable page template is wanted.
- Route -> locals builder: `/` and `/<slug>` use `renderPage`; `/post`, `/post/:slug`,
  `/<pageSlug>/<postSlug>` use `postViewLocals`; the `/` fallback builds its own 4 keys.
- Outside `NODE_ENV=production`, controller files and EJS templates are reloaded on every
  request (no restart needed).

## Locals shapes

### Page shape (`/`, `/<slug>`) — `web.controller.renderPage`

| Key | Content |
| --- | --- |
| `title` | `page.name` |
| `page` | full `pages` row (`id`, `name`, `slug`, `themes`, `metadataDescription`, ...) |
| `theme` | resolved view name (e.g. `home`, `pages`) |
| `databaseError` | `null` normally; message string only on the `/` fallback |
| `navigation` | menu tree from active `pages` (`{ ...page, href, children }`) |
| `posts` | posts of this page (`pagesId = page.id`, `status = 1`; limit 10, max 24) |
| `breadcrumb` | `pages` rows from the root down to this page |
| `children` | direct sub-pages (`pages.pagesId = page.id`) |
| `pagination` | `{ page, limit, total, totalPages, hasPrevPage, hasNextPage }` |

### Post shape (`/post`, `/post/:slug`, `/<pageSlug>/<postSlug>`) — `web.controller.postViewLocals`

One shape for list and detail: keys that do not apply are sent as `null`/`[]`/`''`, so the
view reads every key directly (no `typeof` guards). Detail mode is marked by `post`.

| Key | Content |
| --- | --- |
| `title` | `'Post'` (list) or `post.title` (detail) |
| `navigation` | menu tree |
| `post` | detail post or `null` in list mode |
| `posts` | list rows or `[]` in detail mode |
| `page` | parent page (`status = 1` and `presence = 1`) or `null` |
| `related` | up to 3 other posts of the same `pagesId` |
| `search`, `category` | query filters (`?search=`, `?category=`) |
| `pagination` | list pagination or `null` |
| `login` | Boolean login state copied from `res.locals.login` |

Do not use `themes = 'posts'` for a `/<slug>` page: `renderPage` sends the page shape, which
is not what `posts.ejs` expects (it renders list mode with `post = null` and no filters).

### Home fallback shape (`/` with no landing page or DB down)

`title`, `databaseError`, `navigation`, `posts` (3 newest) — then `home.controller.js`
adds its custom keys. When a landing page exists (`pages.landingPage = 1`), `/` uses the
page shape instead (theme taken from `pages.themes`).

## Login state and Quill editor

- `login` is a global boolean (`res.locals.login`, set in `server.js`) available in every
  EJS view; it is also a local in the post shape.
- `themes/controller/posts.controller.js` ends with `return asLogin(dataReturn);`.
  `asLogin` is a **global function** defined in `system/helper/editor.js` and registered in
  `server.js` (also `context.asLogin`). When `login = true` and `post` exists it returns a
  copy with editor widget markup: `post.content` -> full-toolbar Quill widget
  (`system/view/admin/partials/quill-editor.ejs`) and `post.title` + `post.h1`..`post.h6` ->
  inline contenteditable widget (`system/view/admin/partials/contenteditable.ejs`). Guests get
  the original field values. It never mutates the original post and never throws.
- `themes/controller/pages.controller.js` uses the one-call shortcut
  `const pagesWidgets = await context.getWidget('pagesWidgets')`, which fetches the widget rows
  and passes them through `asLoginWidgets` using `res.locals.login` (equivalent to
  `context.widgets('pagesWidgets', { login })`). When `login = true` every row's `title` and
  `h1`..`h6` become inline contenteditable widgets and
  `content` becomes the full Quill widget, with `mirrel-data-json` targeting table `widgets`
  (`PUT /api/v1/cms/widgets/:id`), and every row is stamped with `action` (login-only widget card
  markup, `''` for guests) by the same system helper (`widgetActionRows` / `widgetActionHtml`).
  Guests get the original values. `themes/view/pages.ejs`
  prints those fields directly with `<%- %>` (no `if (login)` branch) and prints the
  global `cmsFooter` (Quill/Packery/Draggabilly CDN assets + `cms-editor.js` +
  `drag-and-drop.css` + `/env.js` from `res.locals`; empty string for guests).
  Its widget grid is simple Bootstrap markup (same
  shape as `editor-test/drag-drop-bostrap.html`): `<div class="row grid"
  data-mirrel-widget-category="pagesWidgets">` is the
  Packery container and every widget is `<div class="col-*.grid-item" data-id="<%= i.id %>">`;
  when logged in each item also gets a `<span class="mirrel9-drag-handle">` badge, a
  `<span class="mirrel9-delete-handle">Delete</span>` badge (confirm dialog, then
  `DELETE /api/v1/widgets/:id` via `cms-editor.js`, page reload on success) and the **Edit**
  button (`[data-mirrel-action="edit-widget"]`) - all three are the
  `action` property that the system stamps on every widget row (`widgetActionRows` ->
  `widgetActionHtml(id)` in `system/helper/editor.js`, applied automatically by
  `context.getWidget('pagesWidgets')`; `''` when there is no login session), printed with
  `<%- i.action %>` (no `if (login)`
  branch) plus the
  login-only **Add Widget** action bar (`pagesWidgetsAction` in the controller, built by the
  global helper `widgetAddActionHtml('pagesWidgets', login)` in `system/helper/editor.js`:
  `<div class="mirrel9-cms-widget-actions">` + `<button class="mirrel9-btn-primary"
  data-mirrel-action="add-widget" data-mirrel-widget-category="pagesWidgets">Add pagesWidgets</button>`
  + `<span data-mirrel-widget-status role="status" aria-live="polite"></span>`, printed with
  `<%- pagesWidgetsAction %>`; `''` for guests) inside the
  `[data-mirrel-widget-grid-scope]` container. Clicking it calls `POST /api/v1/widgets` with
  `{ category }` (global widget) and reloads the page; add `data-mirrel-pages-id="<id>"`
  to the button or scope container to attach the new widget to a page.
  `cms-editor.js` finds the grid from the `.grid-item` children that have a `.mirrel9-drag-handle`
  (logged-in cards also carry the **Edit** button `<button data-mirrel-action="edit-widget"
  data-mirrel-widget-id="<id>" data-mirrel-widget-data="{id:'<id>', table:'widget'}">`, part of
  `i.action`; the preview bridge part of `cms-editor.js` turns its click into the
  `mirrel9:open-widget-request`
  `postMessage` that opens the Angular CMS widget modal, see "Preview URL bridge" below)
  and reorders them with Packery + Draggabilly; after `dragItemPositioned` it sends
  `{ category, items: [{ id, sorting }] }` to `PUT /api/v1/widgets/sorting`, which updates
  `widget.sorting` WHERE `category = ?` (and still emits `window.mirrelWidgetOrder` plus
  `mirrel:widget-order-change`). Styles live in
  `/system/styles/drag-and-drop.css`, linked from the login-only `cms-footer.ejs`
  (`cmsFooter`), so guest cards use plain Bootstrap layout (the file is still listed in
  `PUBLIC_SYSTEM_ASSETS` in `server.js`, but its `<link>` is only printed when `login`).
- In a view (`themes/view/posts.ejs`): just print the fields - `<%- post.content %>` for the
  Quill editor/article body and `<%- post[field] %>` for `post.title` / `post.h1`..`post.h6`.
  The system replaces those values with widget markup when logged in; guests get the original
  sanitized values. Never write `contenteditable` / `mirrel-data-json` markup in a theme view;
  `cms-editor.js` saves the focused inline field with `Ctrl+S` to its own column via
  `PUT /api/v1/cms/posts/:id` (`{ field, content }`), using no Quill simple toolbar. Print the
  global `cmsFooter` variable before `</body>` - the Quill assets markup when logged in, `''`
  for guests, so no `if (login)` branch is needed:

```ejs
<%- cmsFooter %>
```

`themes/view/pages.ejs` and `themes/view/home.ejs` print the same global on their own; `pages.ejs`
used to wrap `<%- include('./../../system/view/admin/partials/cms-footer') %>` in `if (login)`.
Both forms render the same `cms-footer` markup - `<%- cmsFooter %>` is the recommended one.

`cms-footer` loads, in order: `/system/js/cms-editor.js?v=<n>` (`defer`, login-only),
`/system/styles/drag-and-drop.css`, `/env.js` (`window.apiUrl`), `quill.snow.css` (CDN), the widget
CSS `/system/styles/quill-editor-custom.css` (styles for the `.editor-widget` / `.editor-shell` /
`.editor-actions` / `.editor-status` classes of `quill-editor.ejs` and `.post-inline-widget` /
`.post-inline-editor` / `.post-inline-status` of `contenteditable.ejs`), `quill.js` (CDN),
Packery 3.0.0 + Draggabilly 3.0.0 (CDN); because `cms-editor.js` is deferred it still runs after
the classic CDN tags. `partials/head.ejs` no longer loads `cms-editor.js`, `drag-and-drop.css` or
`/env.js` (it only keeps the Bootstrap CSS + `/assets/style.css`), so guests receive none of them.
`/system/js/cms-editor.js` WAJIB stays inside `system/public/js/` and is loaded only when `login`
is true; its first part is the preview bridge for the CMS `<iframe>`.
The widget grid CSS `/system/styles/drag-and-drop.css` (styles for the `.row.grid` /
`.grid-item` / `.mirrel9-drag-handle` widget markup in `pages.ejs` plus `.packery-drop-placeholder`
and dragging states, and the rule that restores the Bootstrap flex row over the theme
`.grid { display: grid }`) is printed by the same `cms-footer` (login-only); guest pages skip it.
Do not copy those widget rules into `public/assets/style.css`; it only provides the `:root`
variables the widget CSS reads.

Never include or edit `quill-editor.ejs` or `contenteditable.ejs`; the system injects them
through `asLogin` (post rows) and `asLoginWidgets` (widget rows) for `content` and
`title`/`h1`..`h6`. See `system/view/admin/partials/README.md`. Images pasted into the Quill
editor are uploaded by `cms-editor.js` to `POST /api/v1/uploads/clipboard` (with
`tableName=post`/`posts` or `widget`/`widgets`, `tableField=content`, `tableId=record id`) and
stored in `public/upload/clipboard/` (served as `/upload/clipboard/<uuid>.<ext>`), with one row
per upload inserted into `clipboard`; see `public/upload/clipboard/README.md`.

## Global variables (available in every EJS view, no controller needed)

`currentPath`, `year`, `appName`, `login`, `sessionUser`, `apiUrl`, `cmsUrl` (origin of the Angular
CMS, from `CMS_URL`), `formatDate(value, { withTime })`,
`truncate(value, length = 160)`, `plainText(value)`, `pageHref(page)`, `postHref(post)`, and
`cmsFooter` (the `system/view/admin/partials/cms-footer.ejs` markup - Quill/Packery/Draggabilly
CDN tags - when `login` is true, `''` for guests; print it with
`<%- cmsFooter %>` before `</body>`).

Website login lives in the Angular CMS: `GET /login` redirects to `<CMS_URL>/login`, `POST /logout`
clears the session and redirects to `<CMS_URL>/logout`, and the CMS creates the website session
through `POST /api/v1/auth/session`. Theme views do not render Sign in / Sign out controls
(`partials/navbar.ejs` has no login markup); `login` and `sessionUser` stay available for views
that need the login state (e.g. the Quill editor widgets).

## Preview URL bridge (CMS iframe)

The Angular CMS embeds this website in an `<iframe>` on its Home screen and prints the URL of the page
that is open inside it in the top navigator. `/system/js/cms-editor.js` (source:
`system/public/js/cms-editor.js`, its preview bridge part) is printed by the login-only
`cms-footer.ejs` through the global `cmsFooter` (`''` for guests), so the bridge runs for a
logged-in website session (the session inside the CMS iframe is set by
`POST /api/v1/auth/session` from the Angular CMS). It must stay inside `system/public/js/` and
stay login-only - never move it to `themes/view/partials/head.ejs` or `public/`.
`/js/cms-editor.js` is still listed in `PUBLIC_SYSTEM_ASSETS` in `server.js`, so the URL remains
fetchable; the login-only tag in `cms-footer.ejs` is what gates the load.
When the site is framed (`window.parent !== window`) the script sends
`{ type: 'mirrel9:preview-url', url: location.href }` to the parent with `postMessage`:

- once the page is ready (when the deferred script runs, or `DOMContentLoaded`) — covers every
  server-side navigation;
- after `history.pushState`/`replaceState`, `popstate`, and `hashchange` — covers single-page changes;
- in answer to `{ type: 'mirrel9:preview-url-request' }`, which the CMS sends after the iframe `load`
  event; the answer is addressed to `event.origin` (the page that asked).

The same script is the **widget edit bridge**: the login-only widget card "Edit" button that
the system puts into `widgets[].action` (`widgetActionHtml(id)` in `system/helper/editor.js`,
already applied by `context.getWidget(...)`)
(`data-mirrel-action="edit-widget"`, `data-mirrel-widget-id="<id>"`,
also the older `data-mirrel-widget-data="{id:'<id>', table:'widget'}"`) sends

```js
{ type: 'mirrel9:open-widget-request', id: 22 }
```

to the parent with `postMessage` (`'*'`, the CMS validates `event.origin` + `event.source`). The CMS
Home screen then opens its ng-bootstrap widget modal for that `widget.id` (`GET /widgets/:id`,
`PUT /widgets/:id`); saving it calls `SitePreviewService.reload()` so the previewed page reloads with
the change. The click is handled by one delegated `document` listener; the id comes from
`data-mirrel-widget-id` on the button, then `data-mirrel-widget-id`/`data-id` of the closest
`.grid-item`, then `data-mirrel-widget-data`. The button only exists on a login session
(`widgets[].action` is `''` for guests, because opening the widget modal means editing the
widget), and a message from outside the iframe / from another origin / with an invalid id is
ignored by the CMS.

Opened directly (not framed) the bridge does nothing and it never changes the markup or behavior.
The editor parts of `cms-editor.js` only start when login-only markup exists (Quill holders, inline
fields, `.mirrel9-drag-handle`, `[data-mirrel-action="add-widget"]`, `.mirrel9-delete-handle`); a
second load is ignored (`window.__mirrel9CmsEditorLoaded`). The script itself is login-only via
`cms-footer.ejs` / `cmsFooter`. Keep the message type names as they are — they are the contract
with `mirrel9-cms-ng21/src/app/core/services/site-preview.service.ts`. A standalone template with its
own `<head>` (no `partials/head.ejs`) gets no bridge, so the CMS keeps showing its configured preview
URL.

## Debugging with `?data=json`

Every web route returns the **final locals** (after the theme controller merge) as JSON
instead of HTML when the request carries `?data=json`:

```text
GET /beranda?data=json                    -> page shape + home.controller extras
GET /post?data=json                       -> post shape (list mode)
GET /post/<slug>?data=json                -> post shape (detail mode)
GET /<pageSlug>/<postSlug>?data=json      -> post shape (detail mode)
```

This is the fastest way to inspect available variables without reading HTML.

## Rules for this folder

1. **No database queries in EJS.** Put queries in the theme controller (`context.db.query`,
   `context.label/post/widgets`, `context.models.*`) and return the result as a variable.
2. **One view = one top-level file** in `themes/view/` (`sub/foo.ejs` cannot be selected by
   `pages.themes`). File name = `pages.themes` = theme controller name.
3. **Escape by default:** `<%= %>` for data; `<%- %>` only for sanitized HTML
   (e.g. `post.content` and the editor fields rendered by `asLogin`) or `include()`.
4. **No inline CSS/JS.** Put assets in `public/` and reference them with `/assets/...` or
   `/upload/...`; pin CDN versions with SRI (see `partials/head.ejs`).
5. **Shared markup goes in `partials/`**; do not overwrite another page's assets/partials.
6. **All code, comments and UI copy in English** (comments, `<%# ... %>`, developer logs,
   visible text, `aria-label`/`alt`/placeholder, `<html lang="en">`). Database content (seeded
   page names/slugs, post rows) is data, not view markup, so it stays as stored in the database.
7. Do not edit `system/**` or `server.js`; the theme layer cannot register new routes.

## Related documents

- `AI-AGENT/agent-cms.md` — full custom CMS handbook (request flow, `context` API, table data).
- `AI-AGENT/agent-server.md` — core `system/` handbook (routes, models, helpers, schema).
- `AI-AGENT/folder.md` — folder tree and edit rules.
- `themes/controller/README.md` — controller contract, `context` API, `asLogin` source.
- `system/view/admin/partials/README.md` — Quill partials and `asLogin`.
- `themes/controller/<view>.controller.js` — the controller paired with each view.

