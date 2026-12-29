# Internal admin partials (`system/view/admin/partials`)

Internal EJS partials owned by the core system. **Users/theme developers must not edit
or move files in this folder** — it is part of `system/**` and is updated by the core
maintainer. Theme views may only include `cms-footer.ejs` when they need the Quill
assets (see below).

## Files

| File | Rendered by | Purpose |
| --- | --- | --- |
| `quill-editor.ejs` | `system/helper/editor.js` -> global `asLogin(dataReturn)` (`post.content`) and `asLoginWidgets(widgets, { login, table })` (`widget.content`) | Quill widget markup for one `content` field (full toolbar). Contains the `[data-mirrel-editor-widget]` wrapper, a holder with `data-mirrel-editor`, `data-mirrel-editor-field`, `data-quill-placeholder` (`Write content...`), a unique random `id` (`quill-editor-<id>-<field>-<random>`), the initial field `value` (EJS-escaped), and `mirrel-data-json="{id, table, field}"` for the CMS REST API. Locals: `post` (record), `field`, `value`, `table` (CMS alias, default `posts`; widget rows pass `widgets`). Never included by themes directly: theme controllers call `asLogin(dataReturn)` / `asLoginWidgets(...)` and the system replaces `content` when `login` is true. |
| `contenteditable.ejs` | `system/helper/editor.js` -> global `asLogin(dataReturn)` (`post.title` + `post.h1`..`post.h6`) and `asLoginWidgets(...)` (`widget.title` + `widget.h1`..`widget.h6`) | Inline contenteditable widget markup for one `title`/`h1`..`h6` field (no Quill/simple toolbar). Contains the `[data-mirrel-contenteditable-widget]` wrapper, a holder with `data-mirrel-contenteditable`, `data-mirrel-editor-field`, `data-placeholder` (`Write <field>...`), a unique random `id` (`contenteditable-<id>-<field>-<random>`), the initial sanitized field `value` (rendered as HTML because the field is edited directly), `mirrel-data-json="{id, table, field}"` and a `[data-inline-status]` status span. Locals: `post` (record), `field`, `value`, `table` (CMS alias, default `posts`; widget rows pass `widgets`). Never included by themes directly: the system replaces the fields when `login` is true, so the view only prints `<%- record[field] %>`. |
| `cms-footer.ejs` | Included by theme views (e.g. `themes/view/posts.ejs`, `themes/view/pages.ejs`, `themes/view/home.ejs`) only when `login` is true | Login-only bundle, printed in this order: `<script src="/system/js/cms-editor.js?v=20261229-2" defer></script>`, `<link rel="stylesheet" href="/system/styles/drag-and-drop.css">`, `<script src="/env.js"></script>`, then the pinned CDN assets (`quill.snow.css` + `quill.js` 2.0.3, Packery 3.0.0 + Draggabilly 3.0.0, version + SRI `integrity`) and the widget CSS `<link rel="stylesheet" href="/system/styles/quill-editor-custom.css">` (styles for both widget partials). `cms-editor.js` IS printed here (again) since the login-only revision - it is no longer loaded by `themes/view/partials/head.ejs` (that partial keeps only Bootstrap CSS + `/assets/style.css`), so guests get none of these tags. Rule: `/system/js/cms-editor.js` WAJIB stays inside `system/public/js/` (system folder) and is loaded only for a login session; `/js/cms-editor.js` is still listed in `PUBLIC_SYSTEM_ASSETS` in `server.js` (the URL itself is fetchable), the login-only tag is what gates the load. Its first part is the preview bridge for the Angular CMS `<iframe>` (URL report `mirrel9:preview-url`; the widget "Edit" click -> `mirrel9:open-widget-request`, the button comes from `widgets[].action`, stamped by `widgetActionHtml(id)` in `system/helper/editor.js`); the classic CDN tags below run before the deferred script. Include at the end of `<body>` with `<%- include('./../../system/view/admin/partials/cms-footer') %>`. The script also saves the inline `contenteditable` widgets (`title` + `h1`..`h6`) with Ctrl+S, uploads images pasted into the Quill editor to `POST /api/v1/uploads/clipboard` (stored in `public/upload/clipboard/`) and persists widget grid drag & drop order (drag handle `.mirrel9-drag-handle`) via `PUT /api/v1/widgets/sorting` (`{ category, items: [{ id, sorting }] }`; updates `widget.sorting` WHERE `category = ?`). |

## How it connects

1. `themes/controller/<view>.controller.js` builds `dataReturn` (including `login` and `post`)
   and returns `asLogin(dataReturn)`. Widget rows use `await context.getWidget('pagesWidgets')`
   (fetch + `asLoginWidgets` in one call, using `res.locals.login`) or pass rows through
   `asLoginWidgets(widgets, { login })` directly (`themes/controller/pages.controller.js`).
2. `asLogin` / `asLoginWidgets` (`system/helper/editor.js`) replace every editable field when
   `login` is true: `content` with the full-toolbar Quill widget (`quill-editor.ejs`), and
   `title` + `h1`..`h6` with the inline contenteditable widget (`contenteditable.ejs`). Guests
   keep the original sanitized values. Editor metadata carries the target table alias (`posts`
   for posts, `widgets` for widgets). The same helpers also stamp `action` on every widget row
   (`widgetActionRows` -> global `widgetActionHtml(id)`): the login-only drag handle + Delete
   badge + **Edit** button, or `''` for guests - `context.getWidget(...)` / `context.widgets(...)`
   already do this, so the theme controller and the view (`<%- i.action %>`) stay branch-free.
3. The view simply prints the fields (`<%- post.content %>`, `<%- post[field] %>` for the
   heading/title fields, `<%- item[field] %>` for widgets), e.g. `themes/view/posts.ejs` and
   `themes/view/pages.ejs`; it never writes `contenteditable`/`mirrel-data-json` markup itself.
   It includes `cms-footer.ejs` (Quill/Packery/Draggabilly CDN tags + `cms-editor.js`
   + `drag-and-drop.css` + `/env.js`, all login-only), and
   `system/public/js/cms-editor.js` initializes every
   `[data-mirrel-editor]` holder (full `TOOLBAR_FULL`, `data-quill-placeholder`) and every
   `[data-mirrel-contenteditable]` inline field; Ctrl+S saves the active field to its own column
   (`mirrel-data-json` `field`) via `PUT /api/v1/cms/:table/:id` (`posts` or `widgets`).

## Widget CSS

The widget classes used by both partials are styled in
`system/public/styles/quill-editor-custom.css`: `quill-editor.ejs` (`.editor-widget`,
`.editor-shell`, `.editor-actions`, `.editor-status`, `.editor-output` + Quill Snow overrides)
and `contenteditable.ejs` (`.post-inline-widget`, `.post-inline-editor`,
`.post-inline-status`). `cms-footer.ejs` links that file right after `quill.snow.css`, so
every theme gets the same editor look; theme `public/assets/style.css` does not need to (and
should not) duplicate those rules. Colours/radii come from the theme `:root` variables in
`/assets/style.css` with fallbacks.

Widget grid drag & drop markup in `themes/view/pages.ejs` is simple Bootstrap-style markup
(same shape as `editor-test/drag-drop-bostrap.html`): `.row.grid` is the Packery container,
each widget is `.col-6.grid-item` with `data-id`, and the login-only drag handle is
`.mirrel9-drag-handle` (the same `i.action` markup adds `.mirrel9-delete-handle` and the
`.mirrel9-edit-button` for the CMS preview bridge). `system/public/styles/drag-and-drop.css` styles
those elements (flex row,
spacing, handle/delete/edit pills, dragging states, `.packery-drop-placeholder`) and is linked from
`system/view/admin/partials/cms-footer.ejs` (login-only, through `cmsFooter`); `server.js` still
lists that `/system` stylesheet (plus `/js/cms-editor.js`, see above) in `PUBLIC_SYSTEM_ASSETS`,
but the tags are only printed for a logged-in session, so guest pages load neither.
`cms-editor.js` uses
`.grid-item` for Packery (`itemSelector`/`columnWidth`, `gutter: 0`) and `.mirrel9-drag-handle` for
Draggabilly, and detects each grid as the parent of a `.grid-item` that has a `.mirrel9-drag-handle`.
Packery/Draggabilly scripts, `drag-and-drop.css` and `cms-editor.js` are all loaded by
`cms-footer.ejs` only when logged in; a page without `.mirrel9-drag-handle` skips the grid.

Do not add user-editable theme partials here; theme partials belong in
`themes/view/partials/`. See `AI-AGENT/agent-cms.md`, `AI-AGENT/agent-server.md`,
`AI-AGENT/folder.md` and `AI-AGENT/vendor.md` for the full conventions.
