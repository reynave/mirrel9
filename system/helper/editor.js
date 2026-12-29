const path = require('path');
const ejs = require('ejs');

/**
 * Global editor helper for theme controllers.
 *
 * Every editable field of a post or widget row is rendered by an internal
 * widget partial owned by the system:
 * - `content` -> full-toolbar Quill widget (`system/view/admin/partials/quill-editor.ejs`)
 * - `title` and `h1` .. `h6` -> inline contenteditable widget
 *   (`system/view/admin/partials/contenteditable.ejs`), saved with Ctrl+S through
 *   `system/public/js/cms-editor.js` (same CMS endpoint).
 *
 * Content returned to the view/JSON depends on the login state:
 * - login = true  -> `content` and `title`/`h1`..`h6` are replaced by widget
 *                    markup (the original record is never mutated); each editor
 *                    target carries `mirrel-data-json="{ id, table, field }"`
 * - login = false -> data is returned unchanged (original field values)
 *
 * Helpers:
 * - `asLogin(dataReturn)` -> processes `dataReturn.post` (table `posts`)
 * - `asLoginWidgets(widgets, { login, table })` -> processes an array of widget
 *   rows (table `widgets` by default) and stamps every row's `action` with the
 *   login-only widget card markup
 * - `widgetActionHtml(id)` -> login-only widget card markup (drag handle +
 *   delete badge + Edit button), `''`-safe for guests via `widgetActionRows`
 * - `widgetActionRows(widgets, login)` -> stamps `action` on widget rows
 *   (already applied by `context.widgets(...)` / `context.getWidget(...)`)
 * - `widgetAddActionHtml(category, login)` -> login-only "Add Widget" action bar
 *   (button `[data-mirrel-action="add-widget"]` + `[data-mirrel-widget-status]`
 *   message), `''` for guests so a view can print it with no `if (login)` branch
 *
 * Used by `themes/controller/posts.controller.js`:
 *   const dataReturn = { post, login, ... };
 *   return asLogin(dataReturn);
 * Used by `themes/controller/pages.controller.js` (one call via `context.getWidget`,
 * which fetches the rows, applies `asLoginWidgets` using `res.locals.login` and
 * stamps `action`, so the view prints `<%- i.action %>` without a login branch):
 *   const pagesWidgets = await context.getWidget('pagesWidgets');
 * `asLoginWidgets` is also still available directly:
 *   const pagesWidgets = await asLoginWidgets(await context.widgets('pagesWidgets'), { login });
 * `asLogin`, `asLoginWidgets`, `widgetActionHtml`, `widgetActionRows` and
 * `widgetAddActionHtml` are registered as global functions in `server.js` and are
 * also available through `context.asLogin` / `context.asLoginWidgets` /
 * `context.widgetActionHtml` / `context.widgetActionRows` /
 * `context.widgetAddActionHtml` (already bound to `res.locals.login`) /
 * `context.helpers.editor`.
 */

/** Internal admin partials folder owned by the system (outside editable `themes/view`). */
const ADMIN_PARTIALS_DIR = path.join(__dirname, '..', 'view', 'admin', 'partials');

/** Quill editor markup partial (holder `[data-mirrel-editor]`). */
const EDITOR_PARTIAL = path.join(ADMIN_PARTIALS_DIR, 'quill-editor.ejs');

/** Inline contenteditable markup partial (holder `[data-mirrel-contenteditable]`). */
const CONTENTEDITABLE_PARTIAL = path.join(ADMIN_PARTIALS_DIR, 'contenteditable.ejs');

/** `post` column edited with the full Quill toolbar (`quill-editor.ejs`). */
const FULL_FIELD = 'content';

/** `post` columns edited as inline contenteditable widgets (`contenteditable.ejs`). */
const CONTENTEDITABLE_FIELDS = ['title', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6'];

/** Every `post`/`widget` column replaced by an editor widget when `login` is true. */
const EDITOR_FIELDS = [FULL_FIELD, ...CONTENTEDITABLE_FIELDS];

/** CMS table alias used by `asLogin(dataReturn)` for `post` rows. */
const POST_TABLE = 'posts';

/** CMS table alias used by `asLoginWidgets` for `widget` rows. */
const WIDGET_TABLE = 'widgets';

/** Only simple identifiers are accepted as CMS table names (matches cms.model.js). */
const SAFE_TABLE = /^[a-z0-9_]+$/i;

/**
 * Login-only action markup for one widget card (`widgets[].action`).
 * The handle classes carry the `mirrel9-` prefix so custom template classes
 * cannot collide with them; `cms-editor.js` binds drag & drop to
 * `.mirrel9-drag-handle` and the delete flow to `.mirrel9-delete-handle`.
 */
const WIDGET_DRAG_HANDLE_HTML = '<span class="mirrel9-drag-handle" title="Drag to reorder widget" aria-label="Drag to reorder widget">Drag and drop</span>';
const WIDGET_DELETE_HANDLE_HTML = '<span class="mirrel9-delete-handle" title="Delete widget" aria-label="Delete widget">Delete</span>';

/**
 * Login-only action markup for one widget card (`widgets[].action`): the two
 * handle spans plus the **Edit** button read by the preview bridge in
 * `system/public/js/cms-editor.js` (a click posts
 * `{ type: 'mirrel9:open-widget-request', id }` to the Angular CMS Home
 * `<iframe>` parent so the widget modal opens). Editing, dragging and deleting
 * a widget all need the login session, so guests never receive this markup.
 *
 * The button carries `data-mirrel-widget-id` (same value as the card
 * `data-id`) plus the legacy `data-mirrel-widget-data="{id:'<id>', table:'widget'}"`
 * attribute, and the `mirrel9-edit-button` class styled in
 * `system/public/styles/drag-and-drop.css` (pill like the two handles, soft
 * primary variant). Rows whose `id` is not a positive integer get the handles
 * only, because the bridge only accepts a numeric widget id.
 *
 * Global: `global.widgetActionHtml` (server.js), also `context.widgetActionHtml`
 * and `context.helpers.editor.widgetActionHtml`, so every
 * `themes/controller/*.js` can call it without an import.
 *
 * @param {number|string} id widget row id (`widget.id`)
 * @returns {string} HTML markup printed by the view with `<%- i.action %>`
 */
function widgetActionHtml(id) {
  const widgetId = Number(id);
  const parts = [WIDGET_DRAG_HANDLE_HTML, WIDGET_DELETE_HANDLE_HTML];
  if (Number.isInteger(widgetId) && widgetId > 0) {
    parts.push(
      '<button type="button" class="mirrel9-edit-button" data-mirrel-action="edit-widget"'
      + ' data-mirrel-widget-id="' + widgetId + '"'
      + ' data-mirrel-widget-data="{id:\'' + widgetId + '\', table:\'widget\'}"'
      + '>Edit</button>',
    );
  }
  return parts.join('\n');
}

/**
 * Stamp `action` on widget rows for a view: the login-only card markup
 * (`widgetActionHtml(row.id)`) when `login` is true, `''` for guests, so a
 * view can always print `<%- item.action %>` without an `if (login)` branch.
 * Original rows are never mutated; non-object entries pass through as-is.
 *
 * Already applied by `context.widgets(...)` / `context.getWidget(...)` and by
 * `asLoginWidgets`, so theme controllers normally never call it directly.
 *
 * @param {Array<object>} widgets - widget rows
 * @param {boolean} [login] - `true` when a login session is active
 * @returns {Array<object>} rows with `action`
 */
function widgetActionRows(widgets, login) {
  if (!Array.isArray(widgets) || !widgets.length) return widgets;

  const loggedIn = Boolean(login);
  return widgets.map((row) => {
    if (!row || typeof row !== 'object') return row;
    return { ...row, action: loggedIn ? widgetActionHtml(row.id) : '' };
  });
}

/** Default widget category for the Add Widget action bar (`themes/view/pages.ejs`). */
const WIDGET_DEFAULT_CATEGORY = 'pagesWidgets';

/**
 * Escape one value for HTML text/attribute context (used by the Add Widget bar
 * for the category name; `&` first so entities are not double-escaped).
 *
 * @param {*} value
 * @returns {string}
 */
function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Login-only "Add Widget" action bar markup: a real `<button>` that
 * `system/public/js/cms-editor.js` wires with one delegated click listener
 * (`[data-mirrel-action="add-widget"]` -> `POST /api/v1/widgets` body
 * `{ category, pagesId? }`, reload on success) plus the
 * `[data-mirrel-widget-status]` message element that also shows drag & drop
 * order and Delete progress/errors.
 *
 * Markup (`themes/view/pages.ejs`, printed with `<%- pagesWidgetsAction %>`):
 *
 *   <div class="mirrel9-cms-widget-actions">
 *     <button type="button" class="mirrel9-btn-primary"
 *             data-mirrel-action="add-widget"
 *             data-mirrel-widget-category="pagesWidgets">Add pagesWidgets</button>
 *     <span data-mirrel-widget-status role="status" aria-live="polite"></span>
 *   </div>
 *
 * Login only: the endpoint needs a login session, so `login` false (or
 * missing) returns `''` - a view/controller needs no `if (login)` branch.
 * Styled in `system/public/styles/drag-and-drop.css`. Global:
 * `global.widgetAddActionHtml` (server.js); `context.widgetAddActionHtml(category)`
 * already fills `login` from `res.locals.login`; `context.helpers.editor.*` has
 * the raw function too. The category name / button label are HTML-escaped.
 *
 * @param {string} [category='pagesWidgets'] widget category written to
 *   `data-mirrel-widget-category` (and shown in the default button label)
 * @param {boolean|{ login?: boolean, label?: string, pagesId?: number|string }} [login]
 *   login state (`true` = session active) or an options object: `login` = the
 *   state, `label` = custom button text (default `Add <category>`), `pagesId` =
 *   page id written to `data-mirrel-pages-id` so the new widget belongs to that
 *   page (`cms-editor.js` sends it as `pagesId`; omitted = global widget)
 * @returns {string} bar HTML when logged in, `''` for guests
 */
function widgetAddActionHtml(category, login) {
  const opts = login && typeof login === 'object' ? login : { login };
  const loggedIn = Boolean(opts.login);
  if (!loggedIn) return '';

  const safeCategory = String(category == null ? '' : category).trim() || WIDGET_DEFAULT_CATEGORY;
  const categoryHtml = escapeHtml(safeCategory);
  const customLabel = opts.label == null ? '' : String(opts.label).trim();
  const buttonLabel = escapeHtml(customLabel || ('Add ' + safeCategory));

  const pagesIdRaw = String(opts.pagesId == null ? '' : opts.pagesId).trim();
  const pagesId = /^\d+$/.test(pagesIdRaw) && Number(pagesIdRaw) > 0 ? pagesIdRaw : '';
  const pagesIdAttr = pagesId ? ' data-mirrel-pages-id="' + pagesId + '"' : '';

  return '<div class="mirrel9-cms-widget-actions">'
    + '<button type="button" class="mirrel9-btn-primary" data-mirrel-action="add-widget"'
    + ' data-mirrel-widget-category="' + categoryHtml + '"' + pagesIdAttr + '>'
    + buttonLabel
    + '</button>'
    + '<span data-mirrel-widget-status role="status" aria-live="polite"></span>'
    + '</div>';
}

/**
 * Normalize one CMS table alias (`posts` / `widgets`).
 *
 * @param {*} value
 * @param {string} fallback
 * @returns {string}
 */
function normalizeTable(value, fallback) {
  const table = String(value == null ? '' : value).trim().toLowerCase();
  return SAFE_TABLE.test(table) ? table : fallback;
}

/**
 * Render the Quill widget markup for one record field (full toolbar).
 *
 * @param {object} post - `post` or `widget` row (`id` is used for `mirrel-data-json`)
 * @param {{ field?: string, table?: string }} [options] - `field` = column to edit
 *   (default `'content'`); `table` = CMS table alias written to `mirrel-data-json`
 *   (default `'posts'`, widgets use `'widgets'`)
 * @returns {Promise<string>} widget HTML (holder `[data-mirrel-editor]`)
 */
function renderEditorWidget(post, options = {}) {
  const field = String((options && options.field) || FULL_FIELD).trim() || FULL_FIELD;
  const table = normalizeTable(options && options.table, POST_TABLE);
  const value = post && post[field] != null ? String(post[field]) : '';

  return ejs.renderFile(
    EDITOR_PARTIAL,
    { post, field, value, table },
    { views: [ADMIN_PARTIALS_DIR] },
  );
}

/**
 * Render the inline contenteditable widget markup for one record field.
 *
 * @param {object} post - `post` or `widget` row (`id` is used for `mirrel-data-json`)
 * @param {{ field?: string, table?: string }} [options] - `field` = column to edit
 *   (default `'title'`); `table` = CMS table alias written to `mirrel-data-json`
 *   (default `'posts'`, widgets use `'widgets'`)
 * @returns {Promise<string>} widget HTML (holder `[data-mirrel-contenteditable]`)
 */
function renderContentEditableWidget(post, options = {}) {
  const field = String((options && options.field) || 'title').trim() || 'title';
  const table = normalizeTable(options && options.table, POST_TABLE);
  const value = post && post[field] != null ? String(post[field]) : '';

  return ejs.renderFile(
    CONTENTEDITABLE_PARTIAL,
    { post, field, value, table },
    { views: [ADMIN_PARTIALS_DIR] },
  );
}

/**
 * Theme controller return data for the view/JSON according to the login state.
 *
 * - `dataReturn.login = true` + `dataReturn.post` exists -> copy of the data with
 *   every editable post field replaced by its widget markup (`post.content` ->
 *   Quill, `post.title`/`post.h1`..`post.h6` -> contenteditable; the original post
 *   is never mutated).
 * - `login = false` / no post -> original `dataReturn` unchanged
 * - partial render failure -> original `dataReturn` + warning (never throws)
 *
 * @param {object} dataReturn - locals object returned by the theme controller
 * @returns {Promise<object>} dataReturn (with editor widget fields when logged in)
 */
async function asLogin(dataReturn) {
  if (!dataReturn || typeof dataReturn !== 'object') return dataReturn;

  const { login, post } = dataReturn;
  if (!login || !post) return dataReturn;

  let currentField = EDITOR_FIELDS[0];
  let currentPartial = EDITOR_PARTIAL;

  try {
    const nextPost = { ...post };
    for (const field of EDITOR_FIELDS) {
      currentField = field;
      const isContentEditable = CONTENTEDITABLE_FIELDS.includes(field);
      currentPartial = isContentEditable ? CONTENTEDITABLE_PARTIAL : EDITOR_PARTIAL;
      nextPost[field] = isContentEditable
        ? await renderContentEditableWidget(post, { field, table: POST_TABLE })
        : await renderEditorWidget(post, { field, table: POST_TABLE });
    }
    return { ...dataReturn, post: nextPost };
  } catch (error) {
    const partialName = path.basename(currentPartial);
    console.warn(`[CMS] Failed to render ${partialName} partial for field '${currentField}': ${error.message}`);
    return dataReturn;
  }
}

/**
 * Theme controller helper for widget rows (`context.widgets(...)`): when
 * `login` is true, every editable widget field is replaced by its internal
 * editor widget markup so the view can print `<%- item[field] %>`:
 * - `content` -> full-toolbar Quill widget (`quill-editor.ejs`)
 * - `title` and `h1`..`h6` -> inline contenteditable widget (`contenteditable.ejs`)
 *
 * Each row's editor metadata targets the `widgets` CMS alias
 * (`mirrel-data-json="{ id, table: 'widgets', field }"`), so saving goes through
 * `PUT /api/v1/cms/widgets/:id` body `{ field, content }` and Ctrl+S / Save work
 * exactly like post editor fields.
 *
 * - `login` false / empty array -> original array unchanged (original values)
 * - partial render failure -> original array + warning (never throws)
 * - original rows are never mutated
 * - every returned row also carries `action`: the login-only widget card markup
 *   (`widgetActionHtml(row.id)`) when `login` is true, so a view prints
 *   `<%- item.action %>` without an `if (login)` branch
 *
 * @param {Array<object>} widgets - widget rows from `context.widgets(...)`
 * @param {{ login?: boolean, table?: string }} [options] - `login` from view locals;
 *   `table` = CMS table alias (default `'widgets'`)
 * @returns {Promise<Array<object>>} rows with editor widget fields when logged in
 */
async function asLoginWidgets(widgets, options = {}) {
  if (!Array.isArray(widgets) || !widgets.length) return widgets;

  const opts = options && typeof options === 'object' ? options : {};
  if (!opts.login) return widgets;

  const table = normalizeTable(opts.table, WIDGET_TABLE);
  let currentField = EDITOR_FIELDS[0];
  let currentPartial = EDITOR_PARTIAL;

  try {
    const nextWidgets = [];
    for (const row of widgets) {
      if (!row || typeof row !== 'object') {
        nextWidgets.push(row);
        continue;
      }

      const nextRow = { ...row };
      for (const field of EDITOR_FIELDS) {
        currentField = field;
        const isContentEditable = CONTENTEDITABLE_FIELDS.includes(field);
        currentPartial = isContentEditable ? CONTENTEDITABLE_PARTIAL : EDITOR_PARTIAL;
        nextRow[field] = isContentEditable
          ? await renderContentEditableWidget(row, { field, table })
          : await renderEditorWidget(row, { field, table });
      }
      nextWidgets.push(nextRow);
    }
    return widgetActionRows(nextWidgets, true);
  } catch (error) {
    const partialName = path.basename(currentPartial);
    console.warn(`[CMS] Failed to render ${partialName} partial for widget field '${currentField}': ${error.message}`);
    return widgets;
  }
}

module.exports = {
  EDITOR_FIELDS,
  CONTENTEDITABLE_FIELDS,
  POST_TABLE,
  WIDGET_TABLE,
  WIDGET_DRAG_HANDLE_HTML,
  WIDGET_DELETE_HANDLE_HTML,
  renderEditorWidget,
  renderContentEditableWidget,
  widgetActionHtml,
  widgetActionRows,
  widgetAddActionHtml,
  asLogin,
  asLoginWidgets,
};
