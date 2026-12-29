# System public assets (`system/public`)

Static assets owned by the core system that are served at `/system/...` only
when the website login session is active (`req.session.user`). Guests get `404`,
except the files listed in `PUBLIC_SYSTEM_ASSETS` in `server.js`:
`styles/drag-and-drop.css` and `js/cms-editor.js` (those two URLs are still
reachable without login; every other file here is not). Since the `cms-footer.ejs`
revision the `<script>`/`<link>` tags of `js/cms-editor.js` and
`styles/drag-and-drop.css` are printed only by the login-only
`system/view/admin/partials/cms-footer.ejs` (`res.locals.cmsFooter`, `''` for
guests), so guest pages do not load them at all (neither `/env.js`).
`/system/js/cms-editor.js` WAJIB stays inside this system folder and is loaded
only for a logged-in session - do not move it to `public/` or to
`themes/view/partials/head.ejs`. `server.js` serves this folder with `maxAge: 0`
so changes are picked up after revalidation.

- `js/cms-editor.js` - CMS script loaded by
  `system/view/admin/partials/cms-footer.ejs` (`defer`, `?v=<n>`; login-only
  markup through `res.locals.cmsFooter`), never by
  `themes/view/partials/head.ejs` (that partial keeps only Bootstrap CSS +
  `/assets/style.css`).
  Its first part is the **preview bridge**, active only when the page is framed
  (`window.parent !== window`): it reports the open URL to the parent with
  `{ type: 'mirrel9:preview-url', url: location.href }` (on ready, after
  `history.pushState`/`replaceState`/`popstate`/`hashchange`, and in answer to
  `{ type: 'mirrel9:preview-url-request' }`, addressed to `event.origin`) and
  turns a click on a widget "Edit" button
  (`[data-mirrel-action="edit-widget"]`, also `[data-mirrel-widget-data]`) into
  `{ type: 'mirrel9:open-widget-request', id }` so the CMS opens its widget edit
  modal. The button itself is login-only: it comes from `widgets[].action`
  (`widgetActionHtml(id)` in `system/helper/editor.js`, already stamped by
  `context.widgets(...)` / `context.getWidget(...)`), so a guest page has no Edit
  button - and no script tag either, because the bridge only runs for a logged-in
  session (the CMS iframe session is set by `POST /api/v1/auth/session`). The id comes from
  `data-mirrel-widget-id` on the button, then
  `data-mirrel-widget-id`/`data-id` of the closest `.grid-item`, then
  `data-mirrel-widget-data` (`{id:'22', table:'widget'}`). Both messages use
  `targetOrigin: '*'`; the CMS validates `event.origin` + `event.source`.
  Outside an iframe the bridge does nothing. The remaining (editor) parts only
  start when login-only markup exists and initialize the editor widgets for both post and widget rows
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
  (`[data-mirrel-action="add-widget"]`, `data-mirrel-widget-category`; markup from the global
  helper `widgetAddActionHtml(category, login)` in `system/helper/editor.js`, which returns
  `''` for guests) with one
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
  `.mirrel9-delete-handle` danger badge + `aria-busy` state, `.mirrel9-edit-button`
  soft primary pill, `.packery-drop-placeholder` and dragging states; it also restores
  the Bootstrap flex row over the theme `.grid { display: grid }`). It also styles the
  login-only **Add Widget** action bar built by the theme controller
  (`pagesWidgetsAction`): `.mirrel9-cms-widget-actions` (flex row),
  `.mirrel9-btn-primary` (primary pill button with `:hover`/`:active`/`:focus-visible`/
  `:disabled` + `aria-busy` states, reusable standalone) and the
  `[data-mirrel-widget-status]` muted status pill (hidden while `:empty`). Linked
  from `system/view/admin/partials/cms-footer.ejs` (login-only, through the global
  `cmsFooter`); the file itself is still listed in `PUBLIC_SYSTEM_ASSETS`.

Everything here is loaded by `system/view/admin/partials/cms-footer.ejs`, which
theme views include only when `login` is true (or print through the global
`cmsFooter` variable): `js/cms-editor.js` (deferred), `styles/drag-and-drop.css`,
`/env.js`, the Quill/Packery/Draggabilly CDN tags and the widget CSS; the classic
CDN tags run before the deferred `cms-editor.js`. Guests receive none of those
tags. A second load of `cms-editor.js` is ignored
(`window.__mirrel9CmsEditorLoaded`). Do not edit or move files in this folder; see
`system/view/admin/partials/README.md`.

