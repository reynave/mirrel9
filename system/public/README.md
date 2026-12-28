# System public assets (`system/public`)

Static assets owned by the core system that are served at `/system/...` only
when the website login session is active (`req.session.user`). Guests get `404`,
except `styles/drag-and-drop.css` which is public (linked from
`themes/view/partials/head.ejs` so guest widget cards stay styled).
`server.js` serves this folder with `maxAge: 0` so changes are picked up after
revalidation.

- `js/cms-editor.js` - admin/editor-only CMS script (loaded via `cms-footer.ejs` when logged in); initializes the editor widgets for both post and widget rows
  (`content` Quill and inline `contenteditable` for `title` + `h1`..`h6`), including
  Ctrl+S save to `PUT /api/v1/cms/:table/:id` (`posts` or `widgets`) and clipboard image
  paste uploads to `POST /api/v1/uploads/clipboard` (multipart fields `image`,
  `tableName`, `tableField`, `tableId`; files stored in `public/upload/clipboard/`
  and one row inserted into the `clipboard` table, see its `README.md`). It also
  initializes widget drag & drop ordering for the `.row.grid` widget grid in
  `themes/view/pages.ejs`: the parent of every `.grid-item` that has a
  `.mirrel9-drag-handle` becomes a Packery grid (`itemSelector`/`columnWidth: '.grid-item'`,
  `gutter: 0`) and each `.mirrel9-drag-handle` gets Draggabilly;
  on `dragItemPositioned` the visual order is saved to `PUT /api/v1/widgets/sorting`
  (`{ category, items: [{ id, sorting }] }`; updates `widget.sorting` WHERE
  `category = ?`) while still publishing `window.mirrelWidgetOrder`, a console log
  and the `mirrel:widget-order-change` event; save status/errors go to
  `[data-mirrel-widget-status]`.
  It also wires the login-only **Add Widget** button
  (`[data-mirrel-action="add-widget"]`, `data-mirrel-widget-category`) with one
  delegated click listener: posts `{ category, pagesId? }` to `POST /api/v1/widgets`
  using the `/login` session cookie and reloads the page on success so the server
  renders the new widget card; errors are shown in `[data-mirrel-widget-status]`.
  It also wires the login-only **Delete** badge (`.mirrel9-delete-handle`) inside each widget
  `.grid-item` (`themes/view/pages.ejs`) with one delegated click listener:
  `window.confirm`, widget id from `data-mirrel-widget-id`/`data-id` of the
  `.grid-item`, `DELETE /api/v1/widgets/:id` using the `/login` session cookie,
  progress/errors in `[data-mirrel-widget-status]`, then a page reload on success.
- `styles/quill-editor-custom.css` - styles for both internal widget partials
  (`quill-editor.ejs` and `contenteditable.ejs`).
- `styles/drag-and-drop.css` - styles for the widget grid in
  `themes/view/pages.ejs` (`.row.grid`, `.grid-item`, `.mirrel9-drag-handle`,
  `.mirrel9-delete-handle` danger badge + `aria-busy` state,
  `.packery-drop-placeholder` and dragging states; it also restores the Bootstrap
  flex row over the theme `.grid { display: grid }`). Publicly served and linked from
  `themes/view/partials/head.ejs` for all visitors.

Loaded by `system/view/admin/partials/cms-footer.ejs`, which theme views
include only when `login` is true. Do not edit or move files in this folder;
see `system/view/admin/partials/README.md`.

