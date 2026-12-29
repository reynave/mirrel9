const fs = require('fs');
const path = require('path');

/**
 * Resolusi template halaman dari kolom `pages.themes` dan pemuatan theme
 * controller (variable custom per view).
 *
 * Aturan (lihat doc/agent-server.md bagian view):
 * - `pages.themes` kosong -> `themes/view/pages.ejs` (template default halaman).
 * - `pages.themes = 'home'` -> `themes/view/home.ejs`, dst: nama tema = nama file di `themes/view/`.
 * - Tema yang tidak aman/tidak punya file -> fallback `themes/view/pages.ejs`.
 * - Theme controller opsional `themes/controller/<nama view>.controller.js`
 *   (mis. `home`, `pages`, `posts`, atau nama tema custom) dijalankan sebelum
 *   render; hasilnya di-merge ke locals bawaan system.
 */

/** Template default halaman (themes/view/pages.ejs). */
const DEFAULT_PAGE_VIEW = 'pages';

/** Folder view utama; semua tema halaman berupa `themes/view/<theme>.ejs`. */
const VIEWS_DIR = path.join(__dirname, '..', '..', 'themes', 'view');

/** Folder theme controller; satu file per view: `themes/controller/<view>.controller.js`. */
const CONTROLLERS_DIR = path.join(__dirname, '..', '..', 'themes', 'controller');

/** Hanya nama file view yang aman: huruf/angka/garis, tanpa path & ekstensi. */
const SAFE_THEME = /^[a-z0-9][a-z0-9_-]*$/;

/** Tema yang sudah diperingatkan agar log tidak banjir tiap request. */
const warnedThemes = new Set();

/** Theme controller yang ekspornya tidak valid (diperingatkan sekali saja). */
const warnedControllers = new Set();

/**
 * Normalisasi nilai `pages.themes` menjadi nama tema (lowercase, trim).
 *
 * @param {unknown} theme
 * @returns {string}
 */
function normalizeTheme(theme) {
  return String(theme == null ? '' : theme).trim().toLowerCase();
}

/**
 * Cek apakah `themes/view/<name>.ejs` benar-benar ada.
 *
 * @param {string} name - nama tema yang sudah dinormalisasi
 * @param {string} [viewsDir] - folder view (default `server/themes/view`)
 * @returns {boolean}
 */
function pageViewExists(name, viewsDir = VIEWS_DIR) {
  if (!SAFE_THEME.test(name)) return false;

  try {
    return fs.existsSync(path.join(viewsDir, `${name}.ejs`));
  } catch (error) {
    return false;
  }
}

/**
 * Daftar nama tema yang tersedia: semua file `themes/view/<name>.ejs` di root
 * folder view. Subfolder (`partials/`, `auth/`, `error/`) tidak ikut karena
 * `pages.themes` hanya bisa memilih satu file `themes/view/<name>.ejs`; nama
 * yang tidak lolos SAFE_THEME (mis. mengandung spasi) juga dilewati supaya
 * daftar ini sama dengan aturan `pageViewExists`.
 *
 * @param {string} [viewsDir] - folder view (default `server/themes/view`)
 * @returns {string[]} nama tema terurut alfabetis, tanpa ekstensi `.ejs`
 */
function listPageViews(viewsDir = VIEWS_DIR) {
  let entries;

  try {
    entries = fs.readdirSync(viewsDir, { withFileTypes: true });
  } catch (error) {
    return [];
  }

  return entries
    .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith('.ejs'))
    .map((entry) => entry.name.slice(0, -4))
    .filter((name) => SAFE_THEME.test(name))
    .sort();
}

/**
 * Tentukan nama view (tanpa `.ejs`) untuk sebuah halaman.
 *
 * @param {unknown} theme - nilai `pages.themes`
 * @param {string} [viewsDir] - folder view (biasanya `req.app.get('views')`)
 * @returns {string} nama view yang siap dipakai `res.render()`
 */
function resolvePageView(theme, viewsDir = VIEWS_DIR) {
  const name = normalizeTheme(theme);

  // Kosong (kolom default) dan alias `default` (data demo) memakai template halaman.
  if (!name || name === 'default') return DEFAULT_PAGE_VIEW;
  if (pageViewExists(name, viewsDir)) return name;

  if (!warnedThemes.has(name)) {
    warnedThemes.add(name);
    console.warn(
      `[WEB] Tema "${name}" tidak tersedia (butuh file themes/view/${name}.ejs); memakai "${DEFAULT_PAGE_VIEW}".`,
    );
  }

  return DEFAULT_PAGE_VIEW;
}

/**
 * Path file theme controller untuk sebuah nama view.
 * `home` -> `themes/controller/home.controller.js`.
 *
 * @param {string} name - nama view/tema (huruf/angka/`-`/`_`)
 * @param {string} [controllersDir] - folder controller (default `server/themes/controller`)
 * @returns {string|null} path absolut, atau `null` bila nama tidak aman
 */
function themeControllerPath(name, controllersDir = CONTROLLERS_DIR) {
  const key = normalizeTheme(name);
  if (!SAFE_THEME.test(key)) return null;

  return path.join(controllersDir, `${key}.controller.js`);
}

/**
 * Muat fungsi theme controller bila filenya ada.
 * File harus mengekspor function `(locals, context) => object | Promise<object>`.
 * Di luar production cache `require` dihapus agar edit controller langsung
 * terpakai tanpa restart (sama seperti template EJS).
 *
 * @param {string} name - nama view (mis. `home`, `pages`, `posts`)
 * @param {string} [controllersDir]
 * @returns {Function|null}
 */
function loadThemeController(name, controllersDir = CONTROLLERS_DIR) {
  const file = themeControllerPath(name, controllersDir);
  if (!file) return null;

  try {
    if (!fs.existsSync(file)) return null;
    if (process.env.NODE_ENV !== 'production') {
      delete require.cache[require.resolve(file)];
    }
  } catch (error) {
    return null;
  }

  const mod = require(file);
  const handler = typeof mod === 'function'
    ? mod
    : (mod && typeof mod.default === 'function' ? mod.default : null);

  if (!handler && !warnedControllers.has(name)) {
    warnedControllers.add(name);
    console.warn(
      `[WEB] themes/controller/${name}.controller.js harus mengekspor function (locals, context).`,
    );
  }

  return handler;
}

/**
 * Jalankan theme controller sebuah view lalu gabungkan hasilnya ke locals.
 * Tanpa file controller, locals dikembalikan apa adanya (kompatibel penuh).
 *
 * @param {string} viewName - nama view tanpa `.ejs` (mis. `home`, `pages`, `posts`)
 * @param {object} locals - variable bawaan yang sudah disiapkan system
 * @param {object} [context] - akses system untuk controller (lihat buildThemeContext)
 * @returns {Promise<object>} locals final untuk `res.render()` / `res.json()`
 */
async function applyThemeController(viewName, locals, context = {}) {
  const handler = loadThemeController(viewName);
  if (!handler) return locals;

  const extra = await handler(locals, context);
  if (!extra || typeof extra !== 'object' || Array.isArray(extra)) return locals;

  return { ...locals, ...extra };
}

/**
 * Context yang diterima theme controller: request, koneksi database, model,
 * dan helper system. `require` dilakukan di dalam fungsi agar helper theme
 * tetap ringan dan tidak membuat circular dependency saat boot.
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @returns {{ req: object, res: object, params: object, query: object, db: object,
 *   label: Function, post: Function, widgets: Function, getWidget: Function,
 *   models: { label: object, page: object, post: object, user: object, widget: object },
 *   asLogin: Function, asLoginWidgets: Function, widgetActionHtml: Function,
 *   widgetActionRows: Function, widgetAddActionHtml: Function,
 *   helpers: { format: object, sanitize: object, slug: object, pagination: object,
 *     navigation: object, label: object, post: object, widgets: object,
 *     editor: object } }}
 */
function buildThemeContext(req, res) {
  const labelHelper = require('./label');
  const postHelper = require('./post');
  const widgetsHelper = require('./widget');
  const editorHelper = require('./editor');
  const login = Boolean(res && res.locals && res.locals.login);
  // Shortcut satu panggilan: ambil widget category lalu langsung render editor
  // markup saat login (`login` dari res.locals, bisa dioverride lewat options).
  // Contoh: `const pagesWidgets = await context.getWidget('pagesWidgets');`
  const getWidget = (category = '', options = {}) => {
    if (category && typeof category === 'object') {
      const opts = category;
      return widgetsHelper(opts.category || '', { login, ...opts });
    }
    const safeOptions = options && typeof options === 'object' ? options : {};
    return widgetsHelper(category, { login, ...safeOptions });
  };

  return {
    req,
    res,
    params: req && req.params ? req.params : {},
    query: req && req.query ? req.query : {},
    db: require('../model/db'),
    // Shorthand paling simpel: `await context.label('site_name', 'Default')`.
    // Bila label belum ada di tabel `label`, baris dibuat otomatis
    // (`content` = fallback, atau `name` bila fallback kosong).
    // Fungsi ini juga punya `label.get`, `label.row`, `label.all`.
    label: labelHelper,
    // Satu post (object|null): by slug URL (auto-insert bila belum ada) / id.
    // Juga punya `post.all(options)` -> array post.
    post: postHelper,
    // Array widget aktif berdasarkan category `WHERE category = ?`
    // (auto-insert widget default bila category belum ada).
    widgets: widgetsHelper,
    // Ambil widget + editor markup sekaligus sesuai `res.locals.login`:
    // `const pagesWidgets = await context.getWidget('pagesWidgets');`
    // (login false -> baris asli + `action: ''`, login true -> field editor CMS
    // + `action` berisi handle drag, badge Delete, dan tombol Edit).
    getWidget,
    // Data return sesuai status login: login true -> `post.content` diganti
    // widget Quill full, login false -> data asli. `title`/`h1`..`h6` dirender
    // sebagai inline contenteditable oleh theme view.
    // Global: `return asLogin(dataReturn)`.
    asLogin: editorHelper.asLogin,
    // Sama seperti `asLogin`, tetapi untuk array baris widget dari
    // `context.widgets(...)` (target CMS `widgets`, field `title`/`h1`..`h6`/`content`).
    // Global: `await asLoginWidgets(widgets, { login, table })`.
    asLoginWidgets: editorHelper.asLoginWidgets,
    // Markup aksi kartu widget (login-only) untuk satu baris widget:
    // handle drag + badge Delete + tombol Edit. Global: `widgetActionHtml(id)`.
    widgetActionHtml: editorHelper.widgetActionHtml,
    // Stamping `action` ke array widget sesuai status login:
    // `widgetActionRows(widgets, login)` (sudah otomatis lewat `context.widgets`).
    widgetActionRows: editorHelper.widgetActionRows,
    // Markup bar "Add Widget" (login-only) untuk satu category widget: tombol
    // `[data-mirrel-action="add-widget"]` + elemen `[data-mirrel-widget-status]`.
    // `login` sudah diisi dari `res.locals.login`, jadi cukup satu argumen:
    // `const pagesWidgetsAction = context.widgetAddActionHtml('pagesWidgets');`
    // (tamu -> `''`). Opsi: `context.widgetAddActionHtml('pagesWidgets', { label, pagesId, login })`.
    // Global: `widgetAddActionHtml(category, login)`.
    widgetAddActionHtml: (category = '', options) => {
      const overrides = options && typeof options === 'object' ? options : {};
      const loginOverride = typeof options === 'boolean' ? options : overrides.login;
      return editorHelper.widgetAddActionHtml(category, {
        ...overrides,
        login: loginOverride === undefined ? login : Boolean(loginOverride),
      });
    },
    models: {
      label: require('../model/label.model'),
      page: require('../model/page.model'),
      post: require('../model/post.model'),
      user: require('../model/user.model'),
      widget: require('../model/widget.model'),
    },
    helpers: {
      format: require('./format'),
      sanitize: require('./sanitize'),
      slug: require('./slug'),
      pagination: require('./pagination'),
      navigation: require('./navigation'),
      label: labelHelper,
      post: postHelper,
      widgets: widgetsHelper,
      editor: editorHelper,
    },
  };
}

module.exports = {
  DEFAULT_PAGE_VIEW,
  VIEWS_DIR,
  CONTROLLERS_DIR,
  normalizeTheme,
  pageViewExists,
  listPageViews,
  resolvePageView,
  themeControllerPath,
  loadThemeController,
  applyThemeController,
  buildThemeContext,
};
