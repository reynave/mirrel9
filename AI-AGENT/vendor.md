# CDN vendor versions (Quill, Packery, Draggabilly)

The post detail page (`themes/view/posts.ejs`) loads Quill 2.0.3 directly from the jsDelivr CDN,
and the widget grid in `themes/view/pages.ejs` loads Packery 3.0.0 + Draggabilly 3.0.0:

| Asset | Tag in | Version | URL |
| --- | --- | --- | --- |
| CSS Snow | `system/view/admin/partials/cms-footer.ejs` | 2.0.3 | https://cdn.jsdelivr.net/npm/quill@2.0.3/dist/quill.snow.css |
| JS core | `system/view/admin/partials/cms-footer.ejs` | 2.0.3 | https://cdn.jsdelivr.net/npm/quill@2.0.3/dist/quill.js |
| JS layout | `system/view/admin/partials/cms-footer.ejs` | 3.0.0 | https://cdn.jsdelivr.net/npm/packery@3.0.0/dist/packery.pkgd.min.js |
| JS drag | `system/view/admin/partials/cms-footer.ejs` | 3.0.0 | https://cdn.jsdelivr.net/npm/draggabilly@3.0.0/dist/draggabilly.pkgd.min.js |

Every CDN tag uses a pinned version + SRI `integrity` sha384 + `crossorigin="anonymous"`.
`system/view/admin/partials/cms-footer.ejs` also prints
`<script src="/system/js/cms-editor.js?v=<n>" defer></script>`, `<link rel="stylesheet"
href="/system/styles/drag-and-drop.css">` and `<script src="/env.js"></script>` (login-only, like
every other tag in that partial). `server.js` renders that partial once at startup and sends it as
the global view variable `cmsFooter` (the markup when `login` is true, `''` for guests), so views
such as `themes/view/posts.ejs`, `themes/view/pages.ejs` and `themes/view/home.ejs` simply print
`<%- cmsFooter %>` before `</body>` - no `if (login)` include is needed anymore. The footer is an
internal system partial (`system/view/admin/partials/`, do not edit it from a theme). CSP is
disabled in `server.js` (`contentSecurityPolicy: false`) so external CDNs can be used freely.
The browser init lives in `system/public/js/cms-editor.js`: each `[data-mirrel-editor]` holder
(rendered by `system/view/admin/partials/quill-editor.ejs` for `post.content`; unique/random `id`
`quill-editor-<postId>-<field>-<random>`) carries the initial value of its `field` column (escaped
by EJS) and `mirrel-data-json="{id, table, field}"`, and uses `TOOLBAR_FULL` in the
`modules.toolbar` option. `post.title` and `post.h1`..`post.h6` do not use Quill:
`asLogin` renders them with `system/view/admin/partials/contenteditable.ejs` as inline
`contenteditable` widgets (`[data-mirrel-contenteditable]` inside
`[data-mirrel-contenteditable-widget]`, unique/random `id`
`contenteditable-<postId>-<field>-<random>`, `mirrel-data-json`, `[data-inline-status]`), and
`cms-editor.js` saves the focused inline field with Ctrl+S via `PUT /api/v1/cms/posts/:id` body
`{ field, content }` (no `TOOLBAR_SIMPLE`/`resolveToolbar`). For Quill, the script initialises
every holder on the page and finds its buttons/status inside the same
`[data-mirrel-editor-widget]` wrapper; Save writes the `field` column through the same CMS
endpoint. UMD global name: `Quill`.

There is no locally vendored copy at the moment. To drop the CDN, download
`quill.js` and `quill.snow.css` into `public/assets/vendor/quill/`, then change the URLs in
`system/view/admin/partials/cms-footer.ejs` to `/assets/vendor/quill/<file>` (remove
`integrity` / `crossorigin` for local files). Never edit the contents of the vendor file. To
upgrade the version, change the URL + `integrity` in `cms-footer.ejs` (recompute the `sha384`
hash from the new CDN bytes) and update the table above.

Packery + Draggabilly (UMD globals `Packery`, `Draggabilly`) are loaded right after Quill in
`cms-footer.ejs` for the logged-in widget drag & drop grid in `themes/view/pages.ejs`: the
widgets are a Bootstrap `<div class="row grid">` with `<div class="col-6 grid-item"
data-id="...">` cards and, when logged in, a `<span class="mirrel9-drag-handle">` badge (from
`widgets[].action`, stamped by `widgetActionHtml(id)` / `context.getWidget(...)` in
`system/helper/editor.js`, `''` for guests) and the login-only Add Widget bar from
`widgetAddActionHtml(category, login)` in the same helper; their styles
live in `/system/styles/drag-and-drop.css` (printed by the same login-only `cms-footer`; it
restores the Bootstrap flex row over the theme `.grid { display: grid }`). `cms-editor.js`
initializes Packery
(`itemSelector`/`columnWidth: '.grid-item'`, `gutter: 0` because a Packery gutter would not
fit two `.col-6` items on one row) and binds each `.mirrel9-drag-handle` with Draggabilly;
`dragItemPositioned` publishes `{ category, items: [{ id, sorting }] }` on
`window.mirrelWidgetOrder`, logs it, dispatches the bubbling `mirrel:widget-order-change`
event and saves it to `PUT /api/v1/widgets/sorting` (updates `widget.sorting` WHERE
`category = ?`); the optional `[data-mirrel-widget-status]` element reports save status/errors.

Runtime notes:

* Quill 2.0.3 uses the Snow theme; the Snow CSS must be loaded for the toolbar and editor area to render correctly.
* The editor stores semantic HTML (`quill.getSemanticHTML()`), the same format as the
  `post.content` column (or whichever `title`/`h1`..`h6` column the widget edits), and it passes
  `cleanHtml()` (`system/helper/sanitize.js`).
* The toolbar image button handler uses `http(s)://` URLs (not base64 data URLs) so the URL is not
  stripped by `cleanHtml()` when the content is saved through the API.
* Images pasted (or embedded as `data:`/`blob:` in pasted HTML) into the Quill editor are uploaded
  to `POST /api/v1/uploads/clipboard` (multipart `image`, max 5 MB, PNG/JPEG/GIF/WebP by magic
  bytes, plus `tableName=post`, `tableField=content`, `tableId=post.id` from the editor
  `mirrel-data-json`; the server also inserts a `clipboard` row) and inserted as relative
  `/upload/clipboard/<uuid>.<ext>` URLs. See `public/upload/clipboard/README.md`.
* CSP is disabled in `server.js`, so there is no allowlist to maintain when loading
  external scripts/styles.

License: Quill BSD-3-Clause (see the `license` field on npm for the version pinned in the table above).
