# Theme controllers (`themes/controller`)

Optional server-side functions paired **1:1** with a view: `themes/view/<name>.ejs` ->
`themes/controller/<name>.controller.js`. **Editable** — this is the place for custom
variables and manual database queries without touching `system/`.

The system calls a controller through `applyThemeController()` (`system/helper/theme.js:148`)
right before rendering the view - or before returning `?data=json`.

Locals shapes and the view side are documented in `themes/view/README.md`; read that first.

## Files

| File | View | Notes |
| --- | --- | --- |
| `home.controller.js` | `themes/view/home.ejs` | example of `context.label`, `context.post`, `context.widgets` |
| `pages.controller.js` | `themes/view/pages.ejs` | passes the built-in page locals through and returns `pagesWidgets` from the one-call shortcut `await context.getWidget('pagesWidgets')` (editor fields when logged in + `action` stamped by the system: login-only drag/delete/edit markup, `''` for guests) |
| `posts.controller.js` | `themes/view/posts.ejs` | ends with `return asLogin(dataReturn);` (see below) |
| `about.controller.js` | `themes/view/about.ejs` | minimal example (returns only `otherData`) |
| `README.md` | — | this file |

## Contract: one exported function per view

```js
module.exports = async function myController(locals, context) {
  const { title } = locals || {};          // built-in locals ("inherited")
  return { title, customVar: 'value' };    // new / overridden keys only
};
```

- **File name must match the view name** (`about.ejs` -> `about.controller.js`, safe name
  `^[a-z0-9][a-z0-9_-]*$`). No file -> the system still renders with built-in locals.
- Export may be `module.exports = fn` or `exports.default = fn`. Anything else -> warning
  `[WEB] themes/controller/<name>.controller.js harus mengekspor function (locals, context).`
- **`locals`** = built-in locals already prepared by `system/controller/web/web.controller.js`.
  The controller inherits them: the return object is merged with `{ ...locals, ...extra }`
  (`system/helper/theme.js:155`), so unreturned built-in keys still reach the view and the
  same key in the return value overrides the built-in value.
- A non-object return (`null`, array, primitive) is ignored (built-in locals stay).
- Runs before **both** `res.render()` and `?data=json`, so `?data=json` shows the merged
  result (built-in + custom keys).
- Outside `NODE_ENV=production` the file is re-`require`d on every request: edits apply
  without restarting the server.

## Where `locals` come from (inheritance)

```text
system/controller/web/web.controller.js
  landing()        -> fallback locals (4 keys)     or renderPage() -> page shape (9 keys)
  pageDetail()     -> renderPage()                 -> page shape (9 keys)
  postList()       -> postViewLocals()             -> post shape (10 keys)
  postDetail()     -> postViewLocals()             -> post shape (10 keys)
  postDetailByPage()-> postViewLocals()            -> post shape (10 keys)
        |
        v  applyThemeController(view, locals, buildThemeContext(req, res))
  themes/controller/<view>.controller.js  (this folder)
        |
        v  { ...locals, ...extra }
  res.render(view, viewLocals)  |  ?data=json -> res.json(viewLocals)
```

| View (`<name>`) | Built-in locals passed to the controller |
| --- | --- |
| `home` | `title`, `databaseError`, `navigation`, `posts` (fallback); when `/` resolves a landing page it is the page shape instead |
| `pages` | `title`, `page`, `theme`, `databaseError`, `navigation`, `posts`, `breadcrumb`, `children`, `pagination` |
| `posts` | `title`, `navigation`, `post`, `posts`, `page`, `related`, `search`, `category`, `pagination`, `login` |
| custom `<name>` | page shape (the view is rendered by `renderPage`) |

## `context` (second argument)

Built by `buildThemeContext(req, res)` (`system/helper/theme.js:173`). Full reference with
per-option details: `AI-AGENT/agent-cms.md` section 4.3.

| API | Notes |
| --- | --- |
| `context.db.query(sql, params)` | mysql2 `pool.query` -> array of rows, `?` binding. Throws when DB is down -> wrap in `try/catch`. |
| `context.label(name, fallback)` | `label.content`; missing row is auto-inserted. Also `.row(name)` -> `{ id, name, content, href }`, `.all()` -> `{ name: content }`. `label.name` max 50 chars. |
| `context.post(key, options)` | one post by URL slug (number = id; `{ by: 'category' }` read-only); missing slug **auto-inserts** a default post. `.all(options)` -> array. |
| `context.widgets(category, options)` | active widgets (`status = 1`) for a category; unknown category **auto-inserts** one default widget. With `{ login: true }` the rows are passed through `asLoginWidgets` (editor markup); `{ table }` optionally sets the CMS alias. Every row always carries `action` (`widgetActionHtml(row.id)` when logged in, `''` for guests). |
| `context.getWidget(category, options)` | shortcut for `context.widgets(category, { ...options, login: res.locals.login })`: one call/one array, original rows for guests and editor markup for logged-in users, and `action` already filled for the view. |
| `context.models.label/page/post/user/widget` | ready-made models (see `system/model/*.model.js`). |
| `context.helpers.format/sanitize/slug/pagination/navigation/label/post/widgets/editor` | system helpers (see `system/helper/*.js`). |
| `context.asLogin` | same function as the global `asLogin` (see below). |
| `context.asLoginWidgets` | same function as the global `asLoginWidgets` (widget rows from `context.widgets(...)`). |
| `context.widgetAddActionHtml(category, options)` | same helper as the global `widgetAddActionHtml(category, login)` with `login` already read from `res.locals.login`, so `context.widgetAddActionHtml('pagesWidgets')` returns the **Add Widget** bar markup when logged in and `''` for guests. `options` (optional): `{ login, label, pagesId }` (`label` = custom button text, `pagesId` -> `data-mirrel-pages-id`). |
| `context.req`, `context.res`, `context.params`, `context.query` | Express access, e.g. `query.page`, `query.search`. |

Auto-insert note: `label(...)`, `post('<slug>')`, and `widgets('<category>')` **write to the
database** when the data does not exist yet. Use short, stable keys; the fallback becomes the
initial content editable later through the `label` / `post` / `widget` tables.

## `asLogin(dataReturn)` — where it comes from

| Step | File / line |
| --- | --- |
| **Definition** | `system/helper/editor.js:93` — `async function asLogin(dataReturn)` |
| **Export** | `system/helper/editor.js` — `module.exports = { EDITOR_FIELDS, CONTENTEDITABLE_FIELDS, POST_TABLE, WIDGET_TABLE, WIDGET_DRAG_HANDLE_HTML, WIDGET_DELETE_HANDLE_HTML, renderEditorWidget, renderContentEditableWidget, widgetActionHtml, widgetActionRows, widgetAddActionHtml, asLogin, asLoginWidgets }` |
| **Global registration** | `server/server.js` (`const { asLogin, asLoginWidgets, widgetActionHtml, widgetActionRows, widgetAddActionHtml } = require('./system/helper/editor');`, then `global.asLogin = asLogin;`, `global.asLoginWidgets = asLoginWidgets;`, `global.widgetActionHtml = widgetActionHtml;`, `global.widgetActionRows = widgetActionRows;`, `global.widgetAddActionHtml = widgetAddActionHtml;`) |
| **Why no import is needed** | `global.asLogin` / `global.asLoginWidgets` / `global.widgetActionHtml` / `global.widgetActionRows` / `global.widgetAddActionHtml` make the bare identifiers available in every theme controller, e.g. `themes/controller/posts.controller.js` (`return asLogin(dataReturn);`); `themes/controller/pages.controller.js` uses the one-call shortcut `await context.getWidget('pagesWidgets')` (which stamps `action`) plus `widgetAddActionHtml(temp, login)` |
| **Alternative access** | `context.asLogin`, `context.asLoginWidgets`, `context.widgetActionHtml`, `context.widgetActionRows`, `context.widgetAddActionHtml` (login pre-filled from `res.locals.login`), and `context.helpers.editor.*` (`system/helper/theme.js`) |
| **Type declaration** | `system/types/globals.d.ts` — `declare function asLogin<T>(dataReturn: T): Promise<T>`, `declare function asLoginWidgets<T>(widgets: T, options?): Promise<T>`, `declare function widgetActionHtml(id: number \| string): string`, `declare function widgetActionRows<T>(widgets: T, login?): T` and `declare function widgetAddActionHtml(category?, login?): string` |
| **Partial it renders** | `system/view/admin/partials/quill-editor.ejs` for `content` (full toolbar) and `system/view/admin/partials/contenteditable.ejs` for `title` + `h1`..`h6` (inline contenteditable); both internal, never edit or include directly. The `table` local selects the CMS alias (`posts` or `widgets`). |

Behavior (`system/helper/editor.js`):

```text
asLogin(dataReturn)
  not an object                      -> returned as-is
  login false  OR no post            -> returned as-is (original post fields)
  login true   AND post exists       -> copy { ...dataReturn,
                                            post: { ...post,
                                              content: <quill-editor.ejs markup>,
                                              title: <contenteditable.ejs markup>,
                                              h1..h6: <contenteditable.ejs markup> } }
  partial render fails               -> original dataReturn + warning (never throws)
```

- `dataReturn` must contain the view locals you return, including `login` and `post`
  (`login` is a Boolean; in the `posts` shape it is already provided by `postViewLocals`, and
  `posts.controller.js` falls back to `context.res.locals.login`).
- Every editable field is replaced when login is true (`EDITOR_FIELDS = ['content', 'title',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6']` in `system/helper/editor.js`):
  `post.content` uses the complete Quill toolbar (`quill-editor.ejs`), while `post.title` and
  `post.h1`..`post.h6` use the inline contenteditable widget (`contenteditable.ejs`). The theme
  view only prints `<%- post.content %>` and `<%- post[field] %>` - it must not write
  `contenteditable`/`mirrel-data-json` markup itself. `system/public/js/cms-editor.js` saves
  the focused inline field with Ctrl+S (no Quill simple toolbar).
- Every editor target carries `mirrel-data-json="{id, table, field}"`; Quill's Save/Load
  buttons and inline Ctrl+S call `PUT/GET /api/v1/cms/posts/:id` (`PUT` body
  `{ field, content }`) so each editor writes to its own column. Images pasted into the Quill
  editor are uploaded to `POST /api/v1/uploads/clipboard` (the editor sends `tableName=post`,
  `tableField=content`, `tableId=post.id` from the same metadata; the server inserts a `clipboard`
  row) and inserted as relative `/upload/clipboard/<uuid>.<ext>` URLs (see
  `public/upload/clipboard/README.md`).
- The original `post` object is never mutated.
- Returned `post` fields (widget markup when logged in) are used for both the HTML render and
  `?data=json`.
- The view renders `<%- post.content %>` (Quill widget when logged in) and prints the global
  `cmsFooter` variable (`res.locals.cmsFooter` from `server.js`: the
  `system/view/admin/partials/cms-footer` markup when `login` is true, `''` for guests) before
  `</body>` - see `themes/view/README.md` and `system/view/admin/partials/README.md`.

Typical pattern (`themes/controller/posts.controller.js`):

```js
const dataReturn = { title, post, posts, page, related, search, category,
                     pagination, navigation, login };
return asLogin(dataReturn);   // post.content = Quill; title + h1..h6 = contenteditable widgets
```

Widget rows (`context.widgets(...)`) use `context.getWidget` for the one-call package:

```js
const pagesWidgets = await context.getWidget('pagesWidgets');
// login false -> original rows + action: ''; login true -> title/h1..h6 inline contenteditable,
// content full Quill widget, all targets save via PUT /api/v1/cms/widgets/:id,
// and action filled with the widget card markup (drag handle + Delete + Edit button)
// Equivalents: await context.widgets('pagesWidgets', { login })
//              await asLoginWidgets(await context.widgets('pagesWidgets'), { login })
```

- `context.getWidget(category, options)` reads `res.locals.login` (unless `options.login`
  overrides it), fetches through `context.widgets` (including auto-insert), then applies
  `asLoginWidgets`; the result is always an array of widget objects, and every row already
  carries `action` (no mapping in the theme controller).
- `asLoginWidgets(widgets, { login, table })` returns the array unchanged when `login` is
  false, never mutates the original rows, and on partial render failure returns the original
  array + warning (never throws). `table` defaults to the `widgets` CMS alias; the view prints
  `<%- item.title %>`, `<%- item.h1 %>`..`<%- item.h6 %>` and `<%- item.content %>` and prints
  `cms-footer` only when `login` is true (see `themes/view/pages.ejs`; other views can print the
  global `cmsFooter` variable instead).
- `action` (every widget row, both login states) is **stamped by the system**, not by the theme
  controller: `context.widgets(...)` / `context.getWidget(...)` (`system/helper/widget.js`) and
  `asLoginWidgets` (`system/helper/editor.js`) add `action` to each row via
  `widgetActionRows(rows, login)` -> `widgetActionHtml(row.id)` (global function, `server.js`).
  Logged in, `action` is the widget card markup - `<span class="mirrel9-drag-handle">` +
  `<span class="mirrel9-delete-handle">` + the **Edit** button
  `<button type="button" class="mirrel9-edit-button" data-mirrel-action="edit-widget"
  data-mirrel-widget-id="<id>" data-mirrel-widget-data="{id:'<id>', table:'widget'}">Edit</button>`
  (the three classes are styled as pills in `system/public/styles/drag-and-drop.css`); for guests it
  is `''`. All three need the login session: the handles drive drag & drop /
  `DELETE /api/v1/widgets/:id`, and the Edit button is read by the preview bridge of
  `cms-editor.js` (`mirrel9:open-widget-request` -> widget modal in the Angular CMS Home). Numeric
  ids only: a row without a positive integer id gets the handles but no Edit button.
  So a theme controller needs no mapping at all - one line is enough, and the view prints
  `<%- i.action %>` inside each `.grid-item` with no `if (login)` branch:
  ```js
  const pagesWidgets = await context.getWidget('pagesWidgets');
  ```

  ```ejs
  <% pagesWidgets.forEach((i) => { %>
    <div class="col-6 grid-item" data-id="<%= i.id %>">
      <%- i.action %>
      ...
    </div>
  <% }); %>
  ```
- the **Add Widget** bar is stamped by the system too: `widgetAddActionHtml(category, login)`
  (global, `server.js`; `context.widgetAddActionHtml(category)` fills `login` from
  `res.locals.login`) returns the bar markup when logged in and `''` for guests, so the
  controller has no `if (login)` branch either:
  ```js
  const pagesWidgetsAction = widgetAddActionHtml('pagesWidgets', login); // '' for guests
  ```
  ```ejs
  <div class="col-12"><%- pagesWidgetsAction %></div>
  ```
  Logged in, it is `<div class="mirrel9-cms-widget-actions">` + the primary button
  `<button type="button" class="mirrel9-btn-primary" data-mirrel-action="add-widget"
  data-mirrel-widget-category="pagesWidgets">Add pagesWidgets</button>` + the
  `[data-mirrel-widget-status]` message span (also used by drag & drop order and Delete
  status). Optional `options`/second argument object: `{ label, pagesId }` (`label` = custom
  button text, `pagesId` -> `data-mirrel-pages-id` so the new widget belongs to that page).
  Styled in `system/public/styles/drag-and-drop.css` (`.mirrel9-cms-widget-actions`,
  `.mirrel9-btn-primary`, `[data-mirrel-widget-status]`).
- `cms.model.js` allows `widget`/`widgets` to update `content`, `title`, `h1`..`h6`; the `widget`
  table has `h1`..`h6` columns (selected by `widget.model.js`).

## Examples

```js
// Label from the `label` table (auto-inserts 'MIRREL 9' when `site_name` is missing)
const siteName = await context.label('site_name', 'MIRREL 9');

// One post by URL slug + widgets by category (both auto-insert when missing)
const post = await context.post('sample_post');        // slug `sample-post`
const widgets = await context.widgets('categories');   // array of active widgets

// Manual query - wrap in try/catch, DB down throws
let totalPosts = 0;
try {
  const rows = await context.db.query(
    'SELECT COUNT(*) AS total FROM `post` WHERE `status` = 1',
  );
  totalPosts = Number(rows[0] ? rows[0].total : 0);
} catch (error) {
  console.warn(`[THEME] totalPosts failed: ${error.message}`);
}

return { siteName, post, widgets, totalPosts };
```

Global variables from `res.locals` (EJS globals such as `formatDate`, `pageHref`,
`postHref`, `currentPath`, `login`, `cmsFooter`) are **not** injected into controller scope - use
`context.helpers.*`, `context.res.locals`, or `context.req` instead. The global functions
intended for controllers are `asLogin`, `asLoginWidgets`, `widgetActionHtml`,
`widgetActionRows` and `widgetAddActionHtml` (all registered in `server.js`).

## Rules for this folder

1. **All data work lives here, not in EJS.** Views must not query the database; return every
   value the view needs as a local.
2. **File name = view name** (`themes/view/<name>.ejs` <-> `themes/controller/<name>.controller.js`).
   One controller per view; no new routes or endpoints.
3. **Return a plain object** containing the keys the view uses. Built-in keys you do not
   return still reach the view through the merge; return a key only when you add or override it.
4. **Stay idempotent and safe:** `label(...)`, `post('<slug>')`, `widgets('<category>')`
   create rows when missing; prefer stable keys and always pass `try/catch` around manual SQL.
5. **Do not edit `system/**` or `server.js`.** Need a system helper? Use `context.helpers`,
   `context.models`, or `context.db`.
6. **All code, comments, documentation, and UI copy in English** (JSDoc, inline comments, logs,
   view text). English is the primary language of this project: never add new Indonesian text;
   legacy Indonesian strings are translated to English when the file is touched.
7. **Keep the JSDoc header** (`locals` / `context` summary) updated when the contract changes.

## Related documents

- `themes/view/README.md` — views, locals shapes, `?data=json`, Quill include.
- `AI-AGENT/agent-cms.md` — full custom CMS handbook (section 4.3 = `context` API).
- `AI-AGENT/agent-server.md` — core `system/` handbook (routes, models, helpers, schema).
- `AI-AGENT/folder.md` — folder tree and edit rules.
- `system/helper/theme.js` — `applyThemeController`, `buildThemeContext`, `loadThemeController`.
- `system/helper/editor.js` — `asLogin` / `renderEditorWidget` / `renderContentEditableWidget`.
- `system/view/admin/partials/README.md` — editor partials (`quill-editor.ejs`, `contenteditable.ejs`, `cms-footer.ejs`) and how `asLogin` is wired.

