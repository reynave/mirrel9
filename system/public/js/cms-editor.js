/**
 * CMS editor script for logged-in admin/editor views (multiple editors per page).
 *
 * Handles every editor widget rendered for logged-in users by internal system
 * partials in views such as themes/view/posts.ejs and themes/view/pages.ejs:
 * Quill for `content`, inline contenteditable fields, clipboard image uploads
 * and widget drag & drop ordering.
 *
 * This script is kept out of the view (not inline). It WAJIB lives inside the system
 * folder (`server/system/public/js/cms-editor.js`) and is login-only: the tag
 * <script src="/system/js/cms-editor.js?v=<n>" defer></script>
 * is printed by system/view/admin/partials/cms-footer.ejs, whose markup `server.js`
 * sends through `res.locals.cmsFooter` only when `login` is true (`''` for guests).
 * Do not move it to themes/view/partials/head.ejs or to public/ - guests must not
 * receive it. The editor parts only activate when the login-only markup is present
 * (Quill holders, inline fields, `.mirrel9-drag-handle`,
 * `[data-mirrel-action="add-widget"]`, `.mirrel9-delete-handle`); the Quill / Packery
 * / Draggabilly CDN tags come from the same partial (classic scripts at the end of
 * <body>), so they execute before this deferred script.
 *
 * Preview bridge (CMS <iframe>, login session): the Angular CMS shows this website
 * inside an <iframe> on its Home screen and prints the open page URL in the top
 * navigator. A cross-origin iframe cannot read `iframe.contentWindow.location`, so
 * the URL is reported to the parent with `postMessage`:
 *
 *   { type: 'mirrel9:preview-url', url: location.href }
 *
 * sent when the document is ready, after every navigation (patched
 * history.pushState/replaceState, popstate, hashchange) and in answer to
 * `{ type: 'mirrel9:preview-url-request' }` (answered to `event.origin`).
 *
 * Widget "Edit" buttons (`widgets[].action`, login-only) ask the
 * CMS to open its widget edit modal for one `widget` row:
 *
 *   { type: 'mirrel9:open-widget-request', id: 22 }
 *
 * One delegated document click listener on `[data-mirrel-action="edit-widget"]` (also
 * the older `[data-mirrel-widget-data]` button) reads the id from
 * `data-mirrel-widget-id` on the button, then `data-mirrel-widget-id`/`data-id` of the
 * closest `.grid-item`, then `data-mirrel-widget-data` (`{id:'22', table:'widget'}`).
 * Both messages use `targetOrigin: '*'` because the parent origin is unknown here; the
 * CMS validates `event.origin` + `event.source` before using any value. Outside an
 * iframe (`window.parent === window`) the bridge does nothing.
 *
 * Two kinds of editor are supported, both rendered by internal system partials
 * through `asLogin(dataReturn)` / `asLoginWidgets(...)`:
 * 1. Quill editors for `post.content` (full toolbar): holders matching
 *    `[data-mirrel-editor]`, `.quill-editor`, or `#quill-editor` (see
 *    system/view/admin/partials/quill-editor.ejs). Initial content is read from
 *    the holder's textContent (field value escaped by EJS) before Quill starts.
 * 2. Inline contenteditable widgets for `post.title` and `post.h1`..`post.h6`:
 *    holders matching `[data-mirrel-contenteditable]` (or legacy
 *    `[contenteditable="true"][mirrel-data-json]`) rendered by
 *    system/view/admin/partials/contenteditable.ejs. No Quill instance or simple
 *    toolbar is created for these fields.
 *
 * The `mirrel-data-json` attribute contains `{ id, table, field }` for the
 * global CMS REST API target (`field` defaults to `content`):
 *   GET  /api/v1/cms/:table/:id  -> Load the latest record from the server
 *   PUT  /api/v1/cms/:table/:id  -> Save HTML to the `field` column
 *                                   (body `{ field, content }`)
 *
 * Quill buttons and status are looked up inside each editor's own
 * `[data-mirrel-editor-widget]` wrapper through
 * `[data-quill-action="save|load|reset"]` and `[data-quill-status]`, so multiple
 * editors do not collide. Legacy single-editor views with global ids
 * `#quill-save`, `#quill-load`, `#quill-reset`, `#quill-status`, `#quill-output`
 * remain supported. Inline fields use the `[data-inline-status]` element inside
 * their own `[data-mirrel-contenteditable-widget]` wrapper (with a legacy
 * `.post-field` fallback).
 *
 * Pasting an image into a Quill editor (screenshot, "Copy image", or rich HTML
 * with `data:`/`blob:` images) uploads it to the CMS upload REST API:
 *   POST /api/v1/uploads/clipboard  -> multipart fields `image`, `tableName`,
 *                                      `tableField`, `tableId` (from the editor
 *                                      `mirrel-data-json`: table `posts` ->
 *                                      stored as `post`, table `widgets` ->
 *                                      stored as `widget`, field `content`,
 *                                      id = record id)
 *   Response data: `{ id, url: '/upload/clipboard/<uuid>.<ext>', filename, mime, size }`
 * Every upload is also recorded in the `clipboard` table (`tableName = 'post'`
 * or `'widget'`, `tableField = 'content'`, `tableId` = record id). The returned relative URL is
 * inserted as a Quill image embed; cleanHtml() keeps `/upload/clipboard/...`
 * image sources when the post is saved.
 *
 * Widget drag & drop (`themes/view/pages.ejs`): the widgets row is a Bootstrap
 * `.row.grid` whose `.grid-item` children (`.col-6`, `data-id` from the widget
 * row) are laid out with Packery 3.0.0 (`columnWidth`/`itemSelector:
 * '.grid-item'`, `gutter: 0`, styles in `/system/styles/drag-and-drop.css`) and
 * each item with a `.mirrel9-drag-handle` (login-only) is made draggable with
 * Draggabilly 3.0.0 (both scripts are loaded by cms-footer.ejs). On
 * `dragItemPositioned` the new visual order is collected as
 * `{ category, items: [{ id, sorting }] }` (`category` from the grid's
 * `data-mirrel-widget-category`, default `pagesWidgets`), stored on
 * `window.mirrelWidgetOrder`, dispatched on the grid as the bubbling
 * `mirrel:widget-order-change` CustomEvent, and saved with
 * `PUT /api/v1/widgets/sorting` (updates `widget.sorting` WHERE category = ?).
 * The optional `[data-mirrel-widget-status]` element reports saving/saved/errors.
 *
 * Add Widget buttons (`themes/view/pages.ejs`): elements matching
 * `[data-mirrel-action="add-widget"]` carry the widget category in
 * `data-mirrel-widget-category` (e.g. `pagesWidgets`) and optionally a page id
 * in `data-mirrel-pages-id`. Clicking one posts `{ category, pagesId? }` to
 * `POST /api/v1/widgets` (same session cookie / Bearer auth as the CMS editor
 * endpoints) and reloads the page after a successful insert so the server
 * renders the new widget card. The optional `[data-mirrel-widget-status]`
 * element reports progress/errors.
 *
 * Delete Widget handles (`themes/view/pages.ejs`): the login-only
 * `.mirrel9-delete-handle` badge inside a `.grid-item` asks for confirmation, then
 * sends `DELETE /api/v1/widgets/:id` (id from `data-mirrel-widget-id` or
 * `data-id` of the `.grid-item`) with the session cookie and reloads the page
 * on success so the deleted card disappears. Errors are shown in
 * `[data-mirrel-widget-status]` and the handle becomes clickable again.
 *
 * Editor HTML uses the same format as the `post.content` column (see cleanHtml
 * in system/helper/sanitize.js). The CMS endpoint accepts the session cookie
 * from /login or the Authorization: Bearer header. Ctrl+S (Cmd+S on macOS)
 * saves the active editor (Quill or inline contenteditable).
 */

(function () {
  'use strict';

  // Loaded once from system/view/admin/partials/cms-footer.ejs (login-only markup sent as
  // `res.locals.cmsFooter`); a template that prints a <script> tag of its own must not
  // register the listeners twice.
  if (window.__mirrel9CmsEditorLoaded) return;
  window.__mirrel9CmsEditorLoaded = true;

  const HOLDER_SELECTOR = '[data-mirrel-editor], .quill-editor, #quill-editor';
  const INLINE_SELECTOR = '[data-mirrel-contenteditable], [contenteditable="true"][mirrel-data-json]';
  const WIDGET_GRID_ITEM_SELECTOR = '.grid-item';
  // Handle classes carry the `mirrel9-` prefix so custom template classes cannot
  // collide with the login-only handles (top-level consts mirror the CSS names).
  const WIDGET_DRAG_HANDLE_SELECTOR = '.mirrel9-drag-handle';
  const ADD_WIDGET_SELECTOR = '[data-mirrel-action="add-widget"]';
  const DELETE_WIDGET_HANDLE_SELECTOR = '.mirrel9-delete-handle';
  // Preview bridge (CMS iframe): message types and the widget "Edit" button selector.
  const PREVIEW_URL_MESSAGE = 'mirrel9:preview-url';
  const PREVIEW_URL_REQUEST_MESSAGE = 'mirrel9:preview-url-request';
  const OPEN_WIDGET_REQUEST_MESSAGE = 'mirrel9:open-widget-request';
  const EDIT_WIDGET_SELECTOR = '[data-mirrel-action="edit-widget"], [data-mirrel-widget-data]';

  // Clipboard image upload endpoint (admin/editor session or Bearer token).
  const UPLOAD_CLIPBOARD_URL = '/api/v1/uploads/clipboard';
  // Widget insert endpoint (same auth as /uploads/clipboard).
  const WIDGET_CREATE_URL = '/api/v1/widgets';
  // Widget drag & drop order endpoint (updates `sorting` scoped by category).
  const WIDGET_SORTING_URL = '/api/v1/widgets/sorting';
  const EMBEDDED_IMAGE_SRC_RE = /^(data:image\/|blob:)/i;

  // Full toolbar for the only Quill editor (`post.content`, quill-editor.ejs).
  const TOOLBAR_FULL = [
    ['bold', 'italic', 'underline', 'strike'],        // toggled buttons

    [{ 'align': [] }],
    ['blockquote', 'code-block'],
    ['link', 'image', 'video', 'formula'],
    [{ 'list': 'ordered' }, { 'list': 'bullet' }, { 'list': 'check' }],
    [{ 'script': 'sub' }, { 'script': 'super' }],      // superscript/subscript
    [{ 'indent': '-1' }, { 'indent': '+1' }],          // outdent/indent
    [{ 'direction': 'rtl' }],                         // text direction

    [{ 'header': [1, 2, 3, 4, 5, 6, false] }],

    [{ 'color': [] }, { 'background': [] }],          // dropdown with defaults from theme
    [{ 'font': [] }],

    ['clean']                                         // remove formatting button
  ];

  // Editor instances on this page; activeEditor is used for the Ctrl+S shortcut.
  const instances = [];
  const inlineInstances = [];
  let activeEditor = null;

  /** @returns {HTMLElement[]} unique editor holders in document order. */
  function findHolders() {
    const holders = [];
    document.querySelectorAll(HOLDER_SELECTOR).forEach((el) => {
      if (!holders.includes(el)) holders.push(el);
    });
    return holders;
  }

  /** @returns {HTMLElement[]} inline contenteditable fields with CMS metadata. */
  function findInlineFields() {
    return Array.from(document.querySelectorAll(INLINE_SELECTOR));
  }

  /**
   * Widget drag & drop grids: the parent of every `.grid-item` that renders the
   * login-only `.mirrel9-drag-handle` (guest markup has no handle, so it is skipped).
   *
   * @returns {HTMLElement[]} widget drag & drop grid containers.
   */
  function findWidgetGrids() {
    const grids = [];
    document.querySelectorAll(WIDGET_GRID_ITEM_SELECTOR).forEach((item) => {
      const grid = item.parentElement;
      if (!grid || grids.includes(grid)) return;
      if (!grid.querySelector(WIDGET_DRAG_HANDLE_SELECTOR)) return;
      grids.push(grid);
    });
    return grids;
  }

  /** @returns {HTMLElement[]} "Add Widget" buttons rendered for logged-in users. */
  function findAddWidgetButtons() {
    return Array.from(document.querySelectorAll(ADD_WIDGET_SELECTOR));
  }

  /** @returns {HTMLElement[]} "Delete" handles rendered for logged-in users. */
  function findDeleteWidgetHandles() {
    return Array.from(document.querySelectorAll(DELETE_WIDGET_HANDLE_SELECTOR));
  }

  /**
   * Preview bridge for the CMS Home <iframe> (runs whenever this login-only script loads).
   *
   * - Reports the open page URL with `{ type: 'mirrel9:preview-url', url }` when the
   *   document is ready, after every navigation and when the parent asks with
   *   `{ type: 'mirrel9:preview-url-request' }` (answered to `event.origin`).
   * - Turns a click on a widget "Edit" button into
   *   `{ type: 'mirrel9:open-widget-request', id }` so the Angular CMS opens its
   *   widget edit modal for that `widget` row.
   *
   * `targetOrigin` is `'*'` for both messages because the parent origin is unknown
   * here; the CMS validates `event.origin` + `event.source` before using any value.
   * Nothing is registered when the page is not framed (`window.parent === window`).
   */
  function initPreviewBridge() {
    // Not embedded: there is no parent page to inform.
    if (window.parent === window) return;

    /**
     * Tell the embedding page which URL is open.
     *
     * @param {string} [targetOrigin]
     */
    function reportUrl(targetOrigin) {
      try {
        window.parent.postMessage(
          { type: PREVIEW_URL_MESSAGE, url: window.location.href },
          targetOrigin || '*',
        );
      } catch (error) {
        // A blocked parent frame must never break the website.
      }
    }

    const reportCurrentUrl = () => reportUrl('*');

    /**
     * Widget id of an "Edit" button: `data-mirrel-widget-id` on the button, then
     * `data-mirrel-widget-id`/`data-id` of the `.grid-item` card, then the
     * `data-mirrel-widget-data` metadata (`{id:'22', table:'widget'}`).
     *
     * @param {HTMLElement} button
     * @returns {number|null} positive widget id, `null` when none can be read.
     */
    function readWidgetId(button) {
      const ownId = String(button.getAttribute('data-mirrel-widget-id') || '').trim();
      if (/^\d+$/.test(ownId) && Number(ownId) > 0) return Number(ownId);

      const item = button.closest(WIDGET_GRID_ITEM_SELECTOR);
      const itemId = item
        ? String(
          item.getAttribute('data-mirrel-widget-id') || item.getAttribute('data-id') || '',
        ).trim()
        : '';
      if (/^\d+$/.test(itemId) && Number(itemId) > 0) return Number(itemId);

      const meta = button.getAttribute('data-mirrel-widget-data') || '';
      const match = /(?:^|[{,\s])['"]?id['"]?\s*:\s*['"]?(\d+)/i.exec(meta);
      const metaId = match ? Number(match[1]) : 0;
      return metaId > 0 ? metaId : null;
    }

    // One delegated listener for every widget "Edit" button on the page.
    document.addEventListener('click', (event) => {
      const button = event.target instanceof Element
        ? event.target.closest(EDIT_WIDGET_SELECTOR)
        : null;
      if (!button) return;

      const widgetId = readWidgetId(button);
      if (widgetId === null) return;

      event.preventDefault();
      try {
        window.parent.postMessage({ type: OPEN_WIDGET_REQUEST_MESSAGE, id: widgetId }, '*');
      } catch (error) {
        // A blocked parent frame must never break the website.
      }
    });

    // The CMS asks again after the iframe `load` event, as a fallback for a first
    // report that happened before its listener was ready.
    window.addEventListener('message', (event) => {
      if (!event.data || event.data.type !== PREVIEW_URL_REQUEST_MESSAGE) return;
      reportUrl(event.origin || '*');
    });

    // Single-page navigations: patch the history API and follow history events.
    ['pushState', 'replaceState'].forEach((method) => {
      const original = window.history[method];
      if (typeof original !== 'function') return;

      window.history[method] = function () {
        const result = original.apply(this, arguments);
        reportCurrentUrl();
        return result;
      };
    });

    window.addEventListener('popstate', reportCurrentUrl);
    window.addEventListener('hashchange', reportCurrentUrl);

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', reportCurrentUrl);
    } else {
      reportCurrentUrl();
    }
  }

  // Runs as soon as this script loads (cms-footer.ejs, login-only): the bridge must work
  // even on views that render no editor markup, so it does not depend on the checks below.
  initPreviewBridge();

  const holders = findHolders();
  const inlineFields = findInlineFields();
  const widgetGrids = findWidgetGrids();
  const addWidgetButtons = findAddWidgetButtons();
  const deleteWidgetHandles = findDeleteWidgetHandles();
  if (!holders.length && !inlineFields.length && !widgetGrids.length
    && !addWidgetButtons.length && !deleteWidgetHandles.length) return;

  /**
   * Find a control belonging to one editor: prefer the selector inside the
   * widget, then fall back to the legacy global id (only when the page has a
   * single editor).
   *
   * @param {HTMLElement|Document} scope
   * @param {string} selector
   * @param {string} fallbackId
   * @returns {HTMLElement|null}
   */
  function findScoped(scope, selector, fallbackId) {
    const scoped = scope.querySelector(selector);
    if (scoped) return scoped;
    if (holders.length === 1) return document.getElementById(fallbackId);
    return null;
  }

  /**
   * Read CMS target metadata from the `mirrel-data-json` attribute.
   * Supports valid JSON as well as the simple literal format
   * `{id: '12',table: 'posts',field: 'title'}` written by the EJS partial.
   * A missing/invalid `field` falls back to `content`.
   *
   * @param {HTMLElement|null} el
   * @returns {{ id: string|number, table: string, field: string }|null}
   */
  function readEditorMeta(el) {
    if (!el) return null;

    const raw = String(el.getAttribute('mirrel-data-json') || '').trim();
    if (!raw) return null;

    const normalizeField = (value) => {
      const field = String(value == null ? '' : value).trim();
      return /^[A-Za-z0-9_]+$/.test(field) ? field : 'content';
    };

    try {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.table && parsed.id !== undefined && parsed.id !== null && String(parsed.id).trim() !== '') {
        return { id: parsed.id, table: parsed.table, field: normalizeField(parsed.field) };
      }
    } catch (error) {
      // Not valid JSON: continue to the loose parser below.
    }

    const idMatch = raw.match(/\bid\s*:\s*['"]?([^'",}\s]+)['"]?/i);
    const tableMatch = raw.match(/\btable\s*:\s*['"]([^'"]+)['"]/i);
    if (idMatch && tableMatch) {
      const fieldMatch = raw.match(/\bfield\s*:\s*['"]?([^'",}\s]+)['"]?/i);
      return {
        id: idMatch[1],
        table: tableMatch[1],
        field: normalizeField(fieldMatch ? fieldMatch[1] : ''),
      };
    }

    return null;
  }

  /**
   * CMS endpoint URL for one `mirrel-data-json` target.
   *
   * @param {{ id: string|number, table: string, field: string }|null} target
   * @returns {string|null}
   */
  function cmsUrlFor(target) {
    if (!target) return null;
    const table = encodeURIComponent(target.table);
    const id = encodeURIComponent(target.id);
    return `/api/v1/cms/${table}/${id}`;
  }

  /**
   * Column edited by a target (from `mirrel-data-json`; default `content`).
   *
   * @param {{ id: string|number, table: string, field: string }|null} target
   * @returns {string}
   */
  function targetFieldOf(target) {
    return (target && target.field) || 'content';
  }

  /**
   * Send one same-origin request to the CMS REST API and return the parsed JSON
   * envelope. Shared by the CMS save/load calls and clipboard image uploads.
   *
   * @param {string} url
   * @param {RequestInit} options
   * @returns {Promise<object>} JSON payload { success, message, data }
   */
  async function apiRequest(url, options) {
    let response;
    try {
      response = await fetch(url, options);
    } catch (error) {
      throw new Error('Cannot connect to the server.');
    }

    let payload = null;
    try {
      payload = await response.json();
    } catch (error) {
      // Response is not JSON (e.g. an error page): fall back to status code.
    }

    if (!response.ok || !payload || payload.success !== true) {
      if (response.status === 401) {
        throw new Error('Please log in as admin/editor via /login first.');
      }
      if (response.status === 403) {
        throw new Error((payload && payload.message) || 'Your role does not have permission to change content.');
      }
      throw new Error((payload && payload.message) || `Server responded with HTTP ${response.status}.`);
    }

    return payload;
  }

  /**
   * Call the global CMS REST API. The session cookie is sent automatically
   * (same-origin), so users logged in through /login do not need to paste a
   * JWT manually.
   *
   * @param {{ id: string|number, table: string, field: string }|null} target
   * @param {'GET'|'PUT'} method
   * @param {object} [body]
   * @returns {Promise<object>} JSON payload { success, message, data }
   */
  async function cmsRequest(target, method, body) {
    const url = cmsUrlFor(target);
    if (!url) {
      const label = target
        ? `${target.table || '?'}/${target.id || '?'}.${targetFieldOf(target)}`
        : 'editor';
      throw new Error(`Invalid mirrel-data-json metadata on ${label}.`);
    }

    const options = {
      method,
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
    };

    if (body !== undefined) {
      options.headers['Content-Type'] = 'application/json';
      options.body = JSON.stringify(body);
    }

    return apiRequest(url, options);
  }

  /**
   * Upload one clipboard image (screenshot, copied image, or a pasted
   * `data:`/`blob:` image) to POST /api/v1/uploads/clipboard. The editor target
   * metadata is sent as multipart text fields so the server can record the
   * upload in the `clipboard` table (`tableName` always `post`, `tableField`
   * `content`, `tableId` = `post.id`). No Content-Type header is set so the
   * browser adds the multipart boundary itself.
   *
   * @param {Blob} file
   * @param {string} [filename]
   * @param {{ id: string|number, table: string, field: string }|null} target
   * @returns {Promise<string>} public URL `/upload/clipboard/<uuid>.<ext>`
   */
  async function uploadClipboardImage(file, filename, target) {
    if (!target || target.id === undefined || target.id === null || String(target.id).trim() === '') {
      throw new Error('Invalid mirrel-data-json metadata on the editor.');
    }

    const rawTable = String(target.table || '').trim().toLowerCase();
    const tableAliases = { posts: 'post', widgets: 'widget' };
    const tableName = tableAliases[rawTable] || rawTable;

    const form = new FormData();
    form.append('image', file, filename || file.name || 'clipboard-image.png');
    form.append('tableName', tableName);
    form.append('tableField', targetFieldOf(target));
    form.append('tableId', String(target.id));

    const payload = await apiRequest(UPLOAD_CLIPBOARD_URL, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
      body: form,
    });

    const url = payload && payload.data ? payload.data.url : '';
    if (typeof url !== 'string' || !url) {
      throw new Error('Server did not return an image URL.');
    }
    return url;
  }

  /**
   * Collect image File objects from a ClipboardEvent (`clipboardData.items` or
   * `clipboardData.files`). Text/HTML-only pastes return an empty array.
   *
   * @param {ClipboardEvent} event
   * @returns {File[]}
   */
  function clipboardImageFiles(event) {
    const clipboard = event && event.clipboardData;
    if (!clipboard) return [];

    const files = [];
    const addImage = (item) => {
      if (!item || (item.kind && item.kind !== 'file')) return;
      if (!String(item.type || '').toLowerCase().startsWith('image/')) return;
      const file = typeof item.getAsFile === 'function' ? item.getAsFile() : item;
      if (file && !files.includes(file)) files.push(file);
    };

    if (clipboard.items && clipboard.items.length) {
      Array.from(clipboard.items).forEach(addImage);
    } else if (clipboard.files && clipboard.files.length) {
      Array.from(clipboard.files).forEach(addImage);
    }

    return files;
  }

  // Quill 2 UMD from jsDelivr exposes the global `Quill`. Inline fields must
  // still work when the CDN fails, so only Quill holders show the error below.
  const Quill = window.Quill;
  if (!Quill && holders.length) {
    holders.forEach((holder) => {
      const widget = holder.closest('[data-mirrel-editor-widget]');
      const statusEl = findScoped(widget || document, '[data-quill-status]', 'quill-status');
      if (statusEl) statusEl.textContent = 'Failed to load Quill: check the CDN connection.';
    });
  }

  /**
   * Initialize one Quill editor together with its own Save/Load/Reset buttons.
   *
   * @param {HTMLElement} holder
   * @returns {{ id: string, holder: HTMLElement, widget: HTMLElement|null, quill: object, save: Function }}
   */
  function initEditor(holder) {
    const widget = holder.closest('[data-mirrel-editor-widget]');
    const scope = widget || document;

    const outputEl = findScoped(scope, '[data-quill-output]', 'quill-output');
    const statusEl = findScoped(scope, '[data-quill-status]', 'quill-status');
    const btnSave = findScoped(scope, '[data-quill-action="save"]', 'quill-save');
    const btnLoad = findScoped(scope, '[data-quill-action="load"]', 'quill-load');
    const btnReset = findScoped(scope, '[data-quill-action="reset"]', 'quill-reset');

    let statusTimer = null;

    /**
     * Short message next to the buttons (safe when the status element is missing).
     *
     * @param {string} message
     * @param {number} [timeout=3000]
     */
    function flash(message, timeout = 3000) {
      if (!statusEl) return;
      statusEl.textContent = message;
      clearTimeout(statusTimer);
      statusTimer = setTimeout(() => { statusEl.textContent = ''; }, timeout);
    }

    const cmsTarget = readEditorMeta(holder);

    // post.content is EJS-escaped inside the holder; textContent restores it as
    // the original HTML string. Clear the holder first so Quill starts clean.
    let initialHtml = holder.textContent || '';
    holder.textContent = '';

    const quill = new Quill(holder, {
      theme: 'snow',
      placeholder: String(holder.getAttribute('data-quill-placeholder') || '').trim() || 'Write content here...',
      modules: {
        // post.content always uses the full toolbar (quill-editor.ejs).
        toolbar: TOOLBAR_FULL
      }
    });

    /** Quill semantic HTML -> the format accepted by server cleanHtml(). */
    function currentHtml() {
      return typeof quill.getSemanticHTML === 'function'
        ? quill.getSemanticHTML()
        : quill.root.innerHTML;
    }

    /** Replace the whole editor content with new HTML. */
    function setHtml(html) {
      quill.setContents([]);
      if (html) quill.clipboard.dangerouslyPasteHTML(html);
    }

    /** Show the editor HTML in the <pre> panel (textContent = safe). */
    function renderOutput(html) {
      if (outputEl) outputEl.textContent = html;
    }

    // Image handler: use http/https URLs so the server sanitize-html allows
    // them; base64 data URLs from local uploads are stripped by cleanHtml().
    const toolbar = quill.getModule('toolbar');
    if (toolbar && typeof toolbar.addHandler === 'function') {
      toolbar.addHandler('image', () => {
        const url = window.prompt('Image URL (https://...)');
        if (!url) return;

        const value = url.trim();
        if (!/^https?:\/\//i.test(value)) {
          flash('Image URL must start with http:// or https://');
          return;
        }

        const range = quill.getSelection(true);
        const index = range ? range.index : quill.getLength();
        quill.insertEmbed(index, 'image', value, 'user');
        quill.setSelection(index + 1, 0, 'silent');
      });
    }

    // Guards concurrent clipboard image uploads for this editor.
    let isUploadingClipboard = false;

    /** Report the result of one clipboard upload batch through the widget status. */
    function flashUploadResult(uploaded, lastError) {
      if (!lastError) {
        flash(uploaded === 1 ? 'Clipboard image uploaded' : `${uploaded} clipboard images uploaded`);
        return;
      }
      if (uploaded) {
        flash(`${uploaded} image(s) uploaded, the rest failed: ${lastError.message}`, 6000);
        return;
      }
      flash('Failed to upload image: ' + lastError.message, 6000);
    }

    /**
     * Upload clipboard image files to /api/v1/uploads/clipboard, then insert the
     * returned `/upload/clipboard/...` URLs as Quill image embeds at `index`.
     *
     * @param {File[]} files
     * @param {number} index
     */
    async function insertUploadedImages(files, index) {
      if (isUploadingClipboard) {
        flash('Wait for the previous image upload to finish...');
        return;
      }
      isUploadingClipboard = true;
      flash('Uploading clipboard image...', 15000);

      let cursor = Number.isInteger(index) ? Math.max(0, index) : quill.getLength();
      let uploaded = 0;
      let lastError = null;

      try {
        for (const file of files) {
          try {
            const url = await uploadClipboardImage(file, undefined, cmsTarget);
            quill.insertEmbed(cursor, 'image', url, 'user');
            cursor += 1;
            uploaded += 1;
          } catch (error) {
            lastError = error;
            console.error('[MIRREL] Clipboard image upload failed:', error);
          }
        }

        if (uploaded) quill.setSelection(cursor, 0, 'silent');
        flashUploadResult(uploaded, lastError);
      } finally {
        isUploadingClipboard = false;
      }
    }

    /**
     * Rich HTML pastes (Word, Google Docs, web pages) may embed images as `data:`
     * or `blob:` URLs, which cleanHtml() strips on save. Upload each embedded
     * image to the clipboard endpoint and swap its src in the editor delta.
     */
    async function uploadEmbeddedDataImages() {
      if (isUploadingClipboard) return;

      const Delta = quill.getContents().constructor;
      const targets = [];
      let offset = 0;

      quill.getContents().ops.forEach((op) => {
        const insert = op && op.insert;
        if (insert && typeof insert === 'object' && typeof insert.image === 'string'
          && EMBEDDED_IMAGE_SRC_RE.test(insert.image)) {
          targets.push({ index: offset, src: insert.image });
        }
        offset += typeof insert === 'string' ? insert.length : 1;
      });

      if (!targets.length) return;

      isUploadingClipboard = true;
      flash('Uploading clipboard image...', 15000);

      let uploaded = 0;
      let lastError = null;

      try {
        // Replace from the last image to the first so earlier indexes stay valid.
        for (let i = targets.length - 1; i >= 0; i -= 1) {
          const target = targets[i];
          try {
            let blob = await (await fetch(target.src)).blob();
            if (!String(blob.type || '').toLowerCase().startsWith('image/')) {
              const mimeMatch = /^data:(image\/[a-z0-9.+-]+)[;,]/i.exec(target.src);
              blob = blob.slice(0, blob.size, mimeMatch ? mimeMatch[1].toLowerCase() : 'image/png');
            }

            const url = await uploadClipboardImage(blob, undefined, cmsTarget);
            quill.updateContents(
              new Delta().retain(target.index).delete(1).insert({ image: url }),
              'user',
            );
            uploaded += 1;
          } catch (error) {
            lastError = error;
            console.error('[MIRREL] Embedded clipboard image upload failed:', error);
          }
        }

        flashUploadResult(uploaded, lastError);
      } finally {
        isUploadingClipboard = false;
      }
    }

    // Clipboard paste: images copied from the OS or browser (screenshots,
    // "Copy image") arrive as image files. Intercept them on `document` in the
    // capture phase so Quill's own paste handler never sees the binary paste.
    const onPasteCapture = (event) => {
      const target = event.target;
      if (!target || (target !== quill.root && !quill.root.contains(target))) return;

      const files = clipboardImageFiles(event);
      if (files.length) {
        event.preventDefault();
        event.stopPropagation();

        const range = quill.getSelection(true);
        const index = range ? range.index : quill.getLength();
        insertUploadedImages(files, index);
        return;
      }

      // Let Quill paste rich HTML first, then replace embedded data:/blob: images.
      const html = event.clipboardData && typeof event.clipboardData.getData === 'function'
        ? event.clipboardData.getData('text/html')
        : '';
      if (html && /<img\b[^>]*\bsrc\s*=\s*["']?(?:data:image\/|blob:)/i.test(html)) {
        window.setTimeout(() => { uploadEmbeddedDataImages(); }, 80);
      }
    };
    document.addEventListener('paste', onPasteCapture, true);

    if (initialHtml.trim()) {
      quill.clipboard.dangerouslyPasteHTML(initialHtml);
    }

    let changeTimer = null;
    quill.on('text-change', () => {
      clearTimeout(changeTimer);
      changeTimer = setTimeout(() => renderOutput(currentHtml()), 300);
    });
    renderOutput(currentHtml());

    /**
     * Disable a button while a request is running and restore its original label.
     *
     * @param {HTMLButtonElement|null} button
     * @param {boolean} busy
     * @param {string} [busyLabel]
     */
    function setBusy(button, busy, busyLabel) {
      if (!button) return;

      if (busy) {
        if (!button.dataset.idleLabel) button.dataset.idleLabel = button.textContent;
        button.textContent = busyLabel || 'Processing...';
        button.disabled = true;
        button.setAttribute('aria-busy', 'true');
        return;
      }

      if (button.dataset.idleLabel) {
        button.textContent = button.dataset.idleLabel;
        delete button.dataset.idleLabel;
      }
      button.disabled = false;
      button.removeAttribute('aria-busy');
    }

    let isSaving = false;

    /** Save editor content to the database via PUT /api/v1/cms/:table/:id. */
    async function saveContent() {
      if (isSaving) return;
      isSaving = true;

      const html = currentHtml();
      const field = targetFieldOf(cmsTarget);
      setBusy(btnSave, true, 'Saving...');

      try {
        const payload = await cmsRequest(cmsTarget, 'PUT', { field, content: html });
        const savedHtml = payload && payload.data && typeof payload.data[field] === 'string'
          ? payload.data[field]
          : html;

        // Store the server-sanitized result as the Reset baseline.
        initialHtml = savedHtml;
        if (savedHtml !== html) setHtml(savedHtml);
        renderOutput(savedHtml);
        flash('Content saved to server');
      } catch (error) {
        renderOutput(html);
        flash('Save failed: ' + error.message, 5000);
      } finally {
        isSaving = false;
        setBusy(btnSave, false);
      }
    }

    if (btnSave) {
      btnSave.addEventListener('click', saveContent);
    }

    if (btnLoad) {
      btnLoad.addEventListener('click', async () => {
        setBusy(btnLoad, true, 'Loading...');

        try {
          const payload = await cmsRequest(cmsTarget, 'GET');
          const field = targetFieldOf(cmsTarget);
          const content = payload && payload.data && typeof payload.data[field] === 'string'
            ? payload.data[field]
            : '';

          setHtml(content);
          initialHtml = content;
          renderOutput(currentHtml());
          flash('Latest content loaded from server');
        } catch (error) {
          flash('Load failed: ' + error.message, 5000);
        } finally {
          setBusy(btnLoad, false);
        }
      });
    }

    if (btnReset) {
      btnReset.addEventListener('click', () => {
        if (!window.confirm('Revert editor to the latest content from the server?')) return;

        try {
          setHtml(initialHtml);
          renderOutput(currentHtml());
          flash('Reset to initial content');
        } catch (error) {
          flash('Reset failed: ' + error.message, 5000);
        }
      });
    }

    const instance = { id: holder.id || '', holder, widget, quill, save: saveContent };

    // Remember the last focused/selected editor for the Ctrl+S shortcut.
    const markActive = () => { activeEditor = instance; };
    holder.addEventListener('focusin', markActive);
    quill.on('selection-change', (range) => {
      if (range) markActive();
    });

    return instance;
  }

  /**
   * Initialize one inline `contenteditable` field (title / h1..h6).
   *
   * @param {HTMLElement} el
   * @returns {{ id: string, el: HTMLElement, field: string, target: object|null, save: Function }}
   */
  function initInlineEditor(el) {
    const cmsTarget = readEditorMeta(el);
    const field = targetFieldOf(cmsTarget);
    const widget = el.closest('[data-mirrel-contenteditable-widget]');
    const legacyScope = widget ? null : el.closest('.post-field');
    const statusScope = widget || legacyScope;
    const statusEl = statusScope ? statusScope.querySelector('[data-inline-status]') : null;

    let statusTimer = null;
    let isSaving = false;

    /**
     * Short status message inside the field wrapper (safe when missing).
     *
     * @param {string} message
     * @param {number} [timeout=3000]
     */
    function flash(message, timeout = 3000) {
      if (!statusEl) return;
      statusEl.textContent = message;
      clearTimeout(statusTimer);
      statusTimer = setTimeout(() => { statusEl.textContent = ''; }, timeout);
    }

    /** @param {string} state */
    function setSaveState(state) {
      if (state) el.setAttribute('data-save-state', state);
      else el.removeAttribute('data-save-state');
    }

    /** Empty contenteditable often contains only <br>/<p><br></p>; store a clean empty string. */
    function currentHtml() {
      const text = String(el.textContent || '').replace(/\u00a0/g, ' ').trim();
      if (!text) return '';
      return String(el.innerHTML || '').trim();
    }

    /** Save this inline field via PUT /api/v1/cms/:table/:id. */
    async function saveInline() {
      if (isSaving) return;
      if (!cmsTarget) {
        setSaveState('error');
        flash('Save failed: invalid mirrel-data-json metadata.', 5000);
        return;
      }

      isSaving = true;
      setSaveState('saving');
      const html = currentHtml();

      try {
        const payload = await cmsRequest(cmsTarget, 'PUT', { field, content: html });
        const savedHtml = payload && payload.data && typeof payload.data[field] === 'string'
          ? payload.data[field]
          : html;

        // Keep the cursor stable when the server returns the same markup; only
        // refresh innerHTML when sanitization changed it.
        if (savedHtml !== html) el.innerHTML = savedHtml;
        setSaveState('saved');
        flash('Saved to server');
      } catch (error) {
        setSaveState('error');
        flash('Save failed: ' + error.message, 5000);
      } finally {
        isSaving = false;
      }
    }

    const instance = { id: el.id || '', el, field, target: cmsTarget, save: saveInline };

    el.addEventListener('focus', () => { activeEditor = instance; });
    el.addEventListener('input', () => {
      const state = el.getAttribute('data-save-state');
      if (state === 'saved' || state === 'error') setSaveState('');
    });

    return instance;
  }

  /**
   * Initialize drag & drop ordering for one or more widget grids.
   *
   * `themes/view/pages.ejs` renders the widgets as a Bootstrap `.row.grid`
   * container whose `.grid-item` children (`.col-6`, `data-id`) are laid out by
   * Packery and each item with a `.mirrel9-drag-handle` gets a Draggabilly instance. On
   * `dragItemPositioned` the current visual order is collected as
   * `{ category, items: [{ id, sorting }] }`, stored on `window.mirrelWidgetOrder`,
   * fired as `mirrel:widget-order-change` on the grid, and saved to
   * `PUT /api/v1/widgets/sorting` (updates `widget.sorting` WHERE category = ?).
   *
   * @param {HTMLElement[]} grids
   */
  function initWidgetGrids(grids) {
    grids.forEach((grid) => {
      // Guest markup has no drag handle: keep the normal stacked card layout.
      if (!grid.querySelector(WIDGET_DRAG_HANDLE_SELECTOR)) return;

      const scope = grid.closest('[data-mirrel-widget-grid-scope]') || document;
      const statusEl = scope.querySelector('[data-mirrel-widget-status]');
      const setStatus = (message) => {
        if (statusEl) statusEl.textContent = message;
      };

      const scopeCategory = typeof scope.getAttribute === 'function'
        ? scope.getAttribute('data-mirrel-widget-category')
        : '';
      const category = String(
        grid.getAttribute('data-mirrel-widget-category') || scopeCategory || 'pagesWidgets',
      ).trim() || 'pagesWidgets';
      let saveSequence = 0;

      const PackeryCtor = window.Packery;
      const DraggabillyCtor = window.Draggabilly;
      if (typeof PackeryCtor !== 'function' || typeof DraggabillyCtor !== 'function') {
        setStatus('Drag and drop assets failed to load: check the CDN connection.');
        return;
      }

      const pckry = new PackeryCtor(grid, {
        itemSelector: WIDGET_GRID_ITEM_SELECTOR,
        columnWidth: WIDGET_GRID_ITEM_SELECTOR,
        // Spacing comes from the Bootstrap `.row`/`.col-*` gutters (column
        // padding + item padding-bottom in drag-and-drop.css). A Packery gutter
        // would round each 50% column up to `columnWidth + gutter`, so two
        // `.col-6` items would no longer fit on one row.
        gutter: 0,
      });

      grid.querySelectorAll(WIDGET_GRID_ITEM_SELECTOR).forEach((item) => {
        if (!item.querySelector(WIDGET_DRAG_HANDLE_SELECTOR)) return;

        const draggie = new DraggabillyCtor(item, {
          handle: WIDGET_DRAG_HANDLE_SELECTOR,
        });
        pckry.bindDraggabillyEvents(draggie);
      });

      pckry.on('dragItemPositioned', async () => {
        const items = pckry.getItemElements().map((el, index) => ({
          id: el.getAttribute('data-mirrel-widget-id') || el.getAttribute('data-id') || '',
          sorting: index + 1,
        }));
        const payload = { category, items };

        window.mirrelWidgetOrder = payload;
        grid.dispatchEvent(new CustomEvent('mirrel:widget-order-change', {
          bubbles: true,
          detail: payload,
        }));
        console.info('[MIRREL] Widget order changed:', payload);

        if (!items.length || items.some((entry) => !entry.id)) {
          setStatus('Widget order not saved: missing widget id.');
          console.error('[MIRREL] Save widget order skipped: missing widget id.', payload);
          return;
        }

        const requestSequence = ++saveSequence;
        setStatus('Saving widget order...');

        try {
          const response = await apiRequest(WIDGET_SORTING_URL, {
            method: 'PUT',
            credentials: 'same-origin',
            headers: {
              Accept: 'application/json',
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(payload),
          });

          if (requestSequence !== saveSequence) return;
          setStatus((response && response.message) || 'Widget order saved.');
        } catch (error) {
          if (requestSequence !== saveSequence) return;
          setStatus('Save widget order failed: ' + error.message);
          console.error('[MIRREL] Save widget order failed:', error);
        }
      });

      const relayout = () => {
        if (typeof pckry.layout === 'function') pckry.layout();
      };
      if (document.readyState === 'complete') relayout();
      else window.addEventListener('load', relayout);
    });
  }

  /**
   * Wire the "Add Widget" buttons with one delegated document click listener.
   * Clicking `[data-mirrel-action="add-widget"]` reads the category from
   * `data-mirrel-widget-category` (default `pagesWidgets`) and an optional
   * `data-mirrel-pages-id` from the button or its
   * `[data-mirrel-widget-grid-scope]` ancestor, posts the new widget to
   * `POST /api/v1/widgets` and reloads the page on success so the server
   * renders the new card.
   */
  function initAddWidgetButtons() {
    document.addEventListener('click', async (event) => {
      const target = event.target instanceof Element
        ? event.target.closest(ADD_WIDGET_SELECTOR)
        : null;
      if (!target) return;

      event.preventDefault();

      const button = target;
      const scope = button.closest('[data-mirrel-widget-grid-scope]') || document;
      const statusEl = scope.querySelector('[data-mirrel-widget-status]');
      const setStatus = (message) => {
        if (statusEl) statusEl.textContent = message;
      };

      const category = String(button.getAttribute('data-mirrel-widget-category') || 'pagesWidgets').trim()
        || 'pagesWidgets';
      const scopePagesId = typeof scope.getAttribute === 'function'
        ? scope.getAttribute('data-mirrel-pages-id')
        : '';
      const pagesIdRaw = String(button.getAttribute('data-mirrel-pages-id') || scopePagesId || '').trim();
      const pagesIdNumber = /^\d+$/.test(pagesIdRaw) ? Number(pagesIdRaw) : 0;
      const pagesId = Number.isSafeInteger(pagesIdNumber) && pagesIdNumber > 0 ? pagesIdNumber : null;

      if (button.disabled) return;

      const idleLabel = button.textContent;
      button.disabled = true;
      button.setAttribute('aria-busy', 'true');
      button.textContent = 'Adding...';
      setStatus('Creating widget...');

      try {
        const body = { category };
        if (pagesId) body.pagesId = pagesId;

        const payload = await apiRequest(WIDGET_CREATE_URL, {
          method: 'POST',
          credentials: 'same-origin',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(body),
        });

        setStatus((payload && payload.message) || 'Widget created.');
        window.location.reload();
      } catch (error) {
        button.disabled = false;
        button.removeAttribute('aria-busy');
        button.textContent = idleLabel;
        setStatus('Add widget failed: ' + error.message);
        console.error('[MIRREL] Add widget failed:', error);
      }
    });
  }

  /**
   * Delete one widget through `DELETE /api/v1/widgets/:id` (same session
   * cookie / Bearer auth as `POST /api/v1/widgets`).
   *
   * @param {string|number} id
   * @returns {Promise<object>} JSON payload { success, message, data }
   */
  function deleteWidgetRequest(id) {
    return apiRequest(`${WIDGET_CREATE_URL}/${encodeURIComponent(String(id))}`, {
      method: 'DELETE',
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
    });
  }

  /**
   * Wire the login-only `.mirrel9-delete-handle` badges with one delegated document
   * click listener. Clicking one asks for confirmation, reads the widget id
   * from the closest `.grid-item` (`data-mirrel-widget-id` or `data-id`),
   * sends `DELETE /api/v1/widgets/:id` and reloads the page on success so the
   * server re-renders the grid without the deleted card. Status/errors go to
   * `[data-mirrel-widget-status]`, matching the Add Widget button.
   */
  function initWidgetDeleteHandles() {
    document.addEventListener('click', async (event) => {
      const handle = event.target instanceof Element
        ? event.target.closest(DELETE_WIDGET_HANDLE_SELECTOR)
        : null;
      if (!handle) return;

      event.preventDefault();
      if (handle.getAttribute('aria-busy') === 'true') return;

      const item = handle.closest(WIDGET_GRID_ITEM_SELECTOR);
      if (!item) return;

      const scope = handle.closest('[data-mirrel-widget-grid-scope]') || document;
      const statusEl = scope.querySelector('[data-mirrel-widget-status]');
      const setStatus = (message) => {
        if (statusEl) statusEl.textContent = message;
      };

      const id = String(
        item.getAttribute('data-mirrel-widget-id') || item.getAttribute('data-id') || '',
      ).trim();

      if (!id) {
        setStatus('Delete widget failed: missing widget id.');
        console.error('[MIRREL] Delete widget skipped: missing widget id.');
        return;
      }

      if (!window.confirm('Delete this widget? This cannot be undone.')) return;

      handle.setAttribute('aria-busy', 'true');
      item.setAttribute('aria-busy', 'true');
      setStatus('Deleting widget...');

      try {
        const payload = await deleteWidgetRequest(id);
        setStatus((payload && payload.message) || 'Widget deleted.');
        window.location.reload();
      } catch (error) {
        handle.removeAttribute('aria-busy');
        item.removeAttribute('aria-busy');
        setStatus('Delete widget failed: ' + error.message);
        console.error('[MIRREL] Delete widget failed:', error);
      }
    });
  }

  // Initialize EVERY editor on the page:
  // - Quill holders (post.content) only when Quill loaded successfully.
  // - Inline contenteditable fields (title + h1..h6) independently of Quill.
  // - Widget drag & drop grids (Packery + Draggabilly) independently of Quill.
  // - "Add Widget" buttons via one delegated document click listener.
  // - "Delete" handles via one delegated document click listener.
  if (Quill) {
    holders.forEach((holder) => {
      instances.push(initEditor(holder));
    });
  }
  inlineFields.forEach((el) => {
    inlineInstances.push(initInlineEditor(el));
  });
  if (widgetGrids.length) {
    initWidgetGrids(widgetGrids);
  }
  if (addWidgetButtons.length) {
    initAddWidgetButtons();
  }
  if (deleteWidgetHandles.length) {
    initWidgetDeleteHandles();
  }

  // Ctrl+S (Windows/Linux) or Cmd+S (macOS) saves the active editor and prevents
  // the browser's default "Save Page" dialog. The listener is attached in the
  // capture phase so it runs before Quill's keyboard handlers.
  window.addEventListener('keydown', (event) => {
    const modifier = (event.ctrlKey || event.metaKey) && !event.altKey;
    const isSKey = String(event.key || '').toLowerCase() === 's' || event.code === 'KeyS';

    if (!modifier || !isSKey) return;

    event.preventDefault();
    event.stopPropagation();
    if (event.repeat) return;

    // Prefer the editor that actually contains the focused element; fall back to
    // the last focused/selected editor for Ctrl+S after clicking elsewhere.
    let target = inlineInstances.find(
      (inst) => inst.el === document.activeElement || inst.el.contains(document.activeElement),
    ) || instances.find(
      (inst) => inst.widget && inst.widget.contains(document.activeElement),
    ) || activeEditor || null;

    if (!target) {
      const allEditors = instances.concat(inlineInstances);
      if (allEditors.length === 1) target = allEditors[0];
    }
    if (target && typeof target.save === 'function') target.save();
  }, true);

  // Handles for debugging / further integration.
  window.mirrelEditors = instances;
  window.mirrelInlineEditors = inlineInstances;
  window.mirrelEditor = instances[0] ? instances[0].quill : null;
  window.mirrelQuill = window.mirrelEditor;
})();



