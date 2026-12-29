/**
 * Global helpers registered in `server.js` and available in every theme
 * controller (no import needed).
 */

/**
 * Theme controller return helper: when `dataReturn.login` is true and
 * `dataReturn.post` exists, returns a copy with the `post` editor fields
 * replaced by internal widget markup; otherwise returns `dataReturn` unchanged.
 * `post.content` uses the full-toolbar Quill widget
 * (`system/view/admin/partials/quill-editor.ejs`); `post.title` and
 * `post.h1`..`post.h6` use the inline contenteditable widget
 * (`system/view/admin/partials/contenteditable.ejs`).
 */
declare function asLogin<T extends Record<string, any>>(dataReturn: T): Promise<T>;

/**
 * Theme controller return helper for widget rows (`context.widgets(...)`): when
 * `login` is true, returns a copy of the array with every editable widget field
 * (`content`, `title`, `h1`..`h6`) replaced by internal editor widget markup
 * targeting the `widgets` CMS alias and every row stamped with `action` (the
 * login-only widget card markup); otherwise returns the array unchanged.
 */
declare function asLoginWidgets<T extends Array<Record<string, any>>>(
  widgets: T,
  options?: { login?: boolean; table?: string },
): Promise<T>;

/**
 * Login-only action markup for one widget card (`widgets[].action`): the
 * `.mirrel9-drag-handle` badge, the `.mirrel9-delete-handle` badge and the
 * **Edit** button (`[data-mirrel-action="edit-widget"]`) read by the preview
 * bridge in `system/public/js/cms-editor.js`. Rows whose `id` is not a positive
 * integer get the two handles only. Already applied by `context.widgets(...)` /
 * `context.getWidget(...)` and `asLoginWidgets`, so theme controllers normally
 * never call it.
 */
declare function widgetActionHtml(id: number | string): string;

/**
 * Stamp `action` on widget rows: `widgetActionHtml(row.id)` when `login` is
 * true, `''` for guests, so a view can print `<%- item.action %>` without an
 * `if (login)` branch (original rows are never mutated). Already applied by
 * `context.widgets(...)` / `context.getWidget(...)`.
 */
declare function widgetActionRows<T extends Array<Record<string, any>>>(
  widgets: T,
  login?: boolean,
): T;

/**
 * Login-only "Add Widget" action bar markup for one widget category: the
 * `.mirrel9-cms-widget-actions` wrapper with the primary
 * `<button data-mirrel-action="add-widget" data-mirrel-widget-category="...">`
 * (read by `system/public/js/cms-editor.js` -> `POST /api/v1/widgets`) and the
 * `[data-mirrel-widget-status]` message element. Returns `''` when `login` is
 * false/omitted, so a view prints `<%- pagesWidgetsAction %>` with no
 * `if (login)` branch. Pass an options object instead of the boolean to set a
 * custom `label` and/or a `pagesId` (`data-mirrel-pages-id`).
 */
declare function widgetAddActionHtml(
  category?: string,
  login?: boolean | { login?: boolean; label?: string; pagesId?: number | string },
): string;
