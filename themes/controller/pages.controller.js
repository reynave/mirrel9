/**
 * Theme controller for themes/view/pages.ejs
 *
 * Used by `/<slug>` pages and by the landing page when it does not use the
 * `home` theme (also custom themes whose view file does not exist yet and fall
 * back to pages.ejs). `locals` holds the built-in system variables; this file
 * returns the variables used by the view and is the place to add custom
 * variables (manual queries) without touching the system/ folder.
 *
 * Parameters:
 * - locals  : built-in system variables -> title, page, theme, databaseError,
 *             navigation, posts, breadcrumb, children, pagination
 * - context : { req, res, params, query, db, label, post, widgets, models, helpers }
 *             - db.query(sql, params) -> array of rows (mysql2 pool.query)
 *             - label(name, fallback) -> label content from the `label` table
 *               (auto-inserts when missing; row(name) -> { id, name, content, href },
 *               all() -> { name: content })
 *             - post(key, options) -> one post (object) by URL slug; auto-inserts
 *               with the URL slug when missing; post.all(options) -> array of posts
 *             - widgets(category, options) -> array of active widgets for a category
 *               (auto-inserts a default widget when the category has no data yet)
 *             - getWidget(category, options) -> `widgets(category)` already passed
 *               through `asLoginWidgets` using `res.locals.login` (one call/one array)
 *             - widgetAddActionHtml(category, options) -> login-only "Add Widget" bar
 *               markup (`''` for guests), `login` taken from `res.locals.login`
 *             - models.label / page / post / user / widget -> ready-to-use queries
 *             - helpers.format / sanitize / slug / pagination / navigation / label / post / widgets
 *
 * Global variables from res.locals are still automatically available in EJS:
 * currentPath, year, appName, formatDate, truncate, plainText, pageHref,
 * postHref, sessionUser, login (true when a login session is active, false for
 * guests).
 *
 * Widget editor fields (`pagesWidgets` from `context.getWidget('pagesWidgets')`):
 * - login = false -> `pagesWidgets` is an array of original widget rows
 * - login = true  -> `pagesWidgets` is an array of the same widget rows with
 *   `title` and `h1`..`h6` as internal inline contenteditable widgets
 *   (`contenteditable.ejs`) and `content` as the full-toolbar Quill widget
 *   (`quill-editor.ejs`), the same concept as `asLogin(dataReturn)` for a post.
 *   Each editor target saves through `PUT /api/v1/cms/widgets/:id` body
 *   `{ field, content }` via `system/public/js/cms-editor.js`. The original
 *   widget rows are never mutated.
 * - `pagesWidgets[].action` (every row, both cases) is **already provided by the
 *   system**: `context.getWidget('pagesWidgets')` stamps it with
 *   `widgetActionHtml(id)` (`system/helper/editor.js`) when `login` is true
 *   (`.mirrel9-drag-handle` + `.mirrel9-delete-handle` + the **Edit** button
 *   `[data-mirrel-action="edit-widget"]`) or `''` for guests. This controller
 *   therefore needs no mapping at all - it just returns the array. The view
 *   prints `<%- i.action %>` (no `if (login)` branch), so guests keep a plain
 *   Bootstrap `.col-*` grid. Drag & drop / delete / edit are handled by
 *   `system/public/js/cms-editor.js`.
 * - `pagesWidgetsAction` (the "Add Widget" bar, printed with
 *   `<%- pagesWidgetsAction %>` next to the grid) is **also provided by the
 *   system**: `widgetAddActionHtml(category, login)` (global, `system/helper/editor.js`)
 *   returns the bar markup (button `data-mirrel-action="add-widget"` +
 *   `data-mirrel-widget-status`) when `login` is true and `''` for guests, so no
 *   `if (login)` branch is needed anywhere. `context.widgetAddActionHtml(category)`
 *   is the same helper with `login` already read from `res.locals.login`.
 *
 * The returned object is merged into locals (it may override built-in values).
 */

module.exports = async function pagesController(locals, context) {
  const {
    title = '',
    page = null,
    theme = 'pages',
    databaseError = null,
    navigation = [],
    posts = [],
    breadcrumb = [],
    children = [],
    pagination = null, 
    login = Boolean(context && context.res && context.res.locals && context.res.locals.login),
  } = locals || {};

  // Example custom variable (manual query) - uncomment to use:
  // const rows = await context.db.query(
  //   'SELECT COUNT(*) AS total FROM `post` WHERE `pagesId` = ? AND `status` = 1',
  //   [page ? page.id : 0],
  // );
  // const totalPagePosts = Number(rows[0] ? rows[0].total : 0);
  // One call returns an array of widget objects for both cases:
  // - guest     -> original widget rows (raw field values) + `action: ''`
  // - logged in -> rows with `title`, `h1`..`h6` as inline contenteditable
  //                widgets, `content` as the Quill widget, and `action` filled
  //                with the widget card markup (drag handle + Delete badge +
  //                Edit button for the CMS preview bridge)
  // `getWidget` (see system/helper/widget.js + system/helper/editor.js) stamps
  // `action` itself, so the view prints `<%- i.action %>` with no mapping here.
  let temp = 'pagesWidgets';
  const pagesWidgets = await context.getWidget(temp);
  
  // "Add Widget" action bar (`themes/view/pages.ejs` prints it with
  // `<%- pagesWidgetsAction %>`). Built by the global helper
  // `widgetAddActionHtml(category, login)` (`system/helper/editor.js`, registered
  // in `server.js`): login -> bar markup (button
  // `[data-mirrel-action="add-widget"]` + `[data-mirrel-widget-status]`), guest ->
  // `''` (`POST /api/v1/widgets` needs the login session), so the view needs no
  // `if (login)` branch. Shortcut with `login` from `res.locals.login`:
  // `context.widgetAddActionHtml(temp)`. Styled in
  // `system/public/styles/drag-and-drop.css` (`.mirrel9-cms-widget-actions`,
  // `.mirrel9-btn-primary`, `[data-mirrel-widget-status]`).
  const pagesWidgetsAction = widgetAddActionHtml(temp, login);


  const dataReturn =  {
    // Built-in variables used by themes/view/pages.ejs
    title,
    page,
    theme,
    databaseError,
    navigation,
    posts,
    breadcrumb,
    children,
    pagination,
    login,

    // Additional custom variables
    pagesWidgets,
    pagesWidgetsAction,
  };
 
  return asLogin(dataReturn);
};
