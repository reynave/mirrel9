/**
 * Theme controller for themes/view/home.ejs
 *
 * Called by the system every time themes/view/home.ejs is rendered (including
 * while the database is not ready yet). `locals` holds the built-in variables
 * prepared by the system; this file returns the variables used by the view and
 * is the place to add custom variables (including manual database queries)
 * without touching the system/ folder.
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
 *             - models.label / page / post / user / widget -> ready-to-use queries
 *             - helpers.format / sanitize / slug / pagination / navigation / label / post / widgets
 *
 * Global variables from res.locals are still automatically available in EJS:
 * currentPath, year, appName, formatDate, truncate, plainText, pageHref,
 * postHref, sessionUser, login (true when a login session is active, false for
 * guests).
 *
 * The returned object is merged into locals (it may override built-in values).
 * This file runs on the server, so treat it like regular backend code.
 */
module.exports = async function homeController(locals, context) {
  const {
    title = 'Welcome',
    databaseError = null,
    navigation = [],
    posts = [],
    login = Boolean(context.res && context.res.locals && context.res.locals.login),
  } = locals || {};

  // Global login state (res.locals.login from server.js): true when a website
  // login session is active, false for guests. Returned so it is available in
  // the view locals.

  // Example custom variable (manual query) - uncomment to use:
  // const rows = await context.db.query(
  //   'SELECT COUNT(*) AS total FROM `post` WHERE `status` = 1',
  // );
  // const totalPosts = Number(rows[0] ? rows[0].total : 0);

  // Read a label from the `label` table by its `name` column.
  // When `site_name` is missing, the row is auto-inserted with content 'MIRREL 9'.
  // When no fallback is given (`context.label('site_name')`), content = 'site_name'.
  // When the database is not ready, 'MIRREL 9' is still returned without insert.
  const sample1 = await context.label('site_name', 'MIRREL 9');
  const sample2 = await context.label('site_name2', 'MIRREL 9');

  // One post (object): looked up by URL slug (`sampel_post` -> `sampel-post`).
  // When missing, the post is auto-inserted with that URL slug.
  const post = await context.post('sampel_post');
  // All active widgets with category `categories` (array).
  // When the category has no data yet, one default widget is auto-inserted.
  const widgets = await context.widgets('categories');

  // Other variations:
  const site_name = await context.label.row('site_name'); // { id, name, content, href } | null
  // const allLabels = await context.label.all();               // { site_name: '...', ... }
  // const allPosts = await context.post.all({ limit: 6, category: 'pengumuman' });
  // const pageWidgets = await context.widgets('sidebar', { pagesId: 10 });

  return {
    // Built-in variables used by themes/view/home.ejs
    login,
    title,
    databaseError,
    navigation,
    posts,
    sample1,
    sample2,
    site_name,
    post,
    widgets,
  };
};
