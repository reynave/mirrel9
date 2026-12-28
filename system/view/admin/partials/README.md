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
| `cms-footer.ejs` | Included by theme views (e.g. `themes/view/posts.ejs`, `themes/view/pages.ejs`) only when `login` is true | Pinned Quill 2.0.3 CDN assets (`quill.snow.css` and `quill.js`, version + SRI `integrity`), Packery 3.0.0 + Draggabilly 3.0.0 CDN scripts for the widget drag & drop grid (`themes/view/pages.ejs`), the widget CSS `<link rel="stylesheet" href="/system/styles/quill-editor-custom.css">` (styles for both widget partials) and `<script src="/system/js/cms-editor.js">`. Include at the end of `<body>` with `<%- include('./../../system/view/admin/partials/cms-footer') %>`. The script also saves the inline `contenteditable` widgets (`title` + `h1`..`h6`) with Ctrl+S, uploads images pasted into the Quill editor to `POST /api/v1/uploads/clipboard` (stored in `public/upload/clipboard/`) and persists widget grid drag & drop order (drag handle `.mirrel9-drag-handle`) via `PUT /api/v1/widgets/sorting` (`{ category, items: [{ id, sorting }] }`; updates `widget.sorting` WHERE `category = ?`). |

## How it connects

1. `themes/controller/<view>.controller.js` builds `dataReturn` (including `login` and `post`)
   and returns `asLogin(dataReturn)`. Widget rows use `await context.getWidget('pagesWidgets')`
   (fetch + `asLoginWidgets` in one call, using `res.locals.login`) or pass rows through
   `asLoginWidgets(widgets, { login })` directly (`themes/controller/pages.controller.js`).
2. `asLogin` / `asLoginWidgets` (`system/helper/editor.js`) replace every editable field when
   `login` is true: `content` with the full-toolbar Quill widget (`quill-editor.ejs`), and
   `title` + `h1`..`h6` with the inline contenteditable widget (`contenteditable.ejs`). Guests
   keep the original sanitized values. Editor metadata carries the target table alias (`posts`
   for posts, `widgets` for widgets).
3. The view simply prints the fields (`<%- post.content %>`, `<%- post[field] %>` for the
   heading/title fields, `<%- item[field] %>` for widgets), e.g. `themes/view/posts.ejs` and
   `themes/view/pages.ejs`; it never writes `contenteditable`/`mirrel-data-json` markup itself.
   It includes `cms-footer.ejs` so `system/public/js/cms-editor.js` initializes every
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
`.mirrel9-drag-handle`. `system/public/styles/drag-and-drop.css` styles those elements (flex row,
spacing, handle badge, dragging states, `.packery-drop-placeholder`) and is linked from
`themes/view/partials/head.ejs` for every visitor; `server.js` publicly serves that single
`/system` stylesheet so guest widget cards keep the same layout. `cms-editor.js` uses
`.grid-item` for Packery (`itemSelector`/`columnWidth`, `gutter: 0`) and `.mirrel9-drag-handle` for
Draggabilly, and detects each grid as the parent of a `.grid-item` that has a `.mirrel9-drag-handle`.
Packery/Draggabilly scripts are loaded by `cms-footer.ejs` only when logged in.

Do not add user-editable theme partials here; theme partials belong in
`themes/view/partials/`. See `AI-AGENT/agent-cms.md`, `AI-AGENT/agent-server.md`,
`AI-AGENT/folder.md` and `AI-AGENT/vendor.md` for the full conventions.
