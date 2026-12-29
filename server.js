require('dotenv').config();

const fs = require('fs');
const path = require('path');
const express = require('express');
const ejs = require('ejs');
const session = require('express-session');
const helmet = require('helmet');
const cors = require('cors');

const router = require('./system/router');
const installRouter = require('./install');
const { notFoundHandler, errorHandler } = require('./system/middleware/error.middleware');
const {
  SESSION_COOKIE_NAME,
  getSessionCookieOptions,
} = require('./system/middleware/session.middleware');
const db = require('./system/model/db');
const { formatDate, truncate } = require('./system/helper/format');
const { cleanText } = require('./system/helper/sanitize');
const { pageHref, postHref } = require('./system/helper/navigation');
const { getCmsUrl } = require('./system/helper/cms');
const {
  asLogin,
  asLoginWidgets,
  widgetActionHtml,
  widgetActionRows,
  widgetAddActionHtml,
} = require('./system/helper/editor');

// Global functions for theme controllers:
// - asLogin(dataReturn): parses `dataReturn` and swaps the post editor fields
//   (`content` -> Quill widget; `title`, `h1`..`h6` -> inline contenteditable)
//   with internal partial markup only when `login` is true.
// - asLoginWidgets(widgets, { login, table }): same swap for `context.widgets(...)`
//   rows (editor metadata targets the `widgets` CMS alias) and stamps `action`.
// - widgetActionHtml(id): login-only widget card markup (drag handle + delete
//   badge + Edit button) for every `themes/controller/*.js`.
// - widgetActionRows(widgets, login): stamps `action` on widget rows
//   (already done by `context.widgets(...)` / `context.getWidget(...)`).
// - widgetAddActionHtml(category, login): login-only "Add Widget" action bar
//   (button `[data-mirrel-action="add-widget"]` + `[data-mirrel-widget-status]`),
//   `''` for guests - e.g. `const pagesWidgetsAction =
//   widgetAddActionHtml('pagesWidgets', login);`.
global.asLogin = asLogin;
global.asLoginWidgets = asLoginWidgets;
global.widgetActionHtml = widgetActionHtml;
global.widgetActionRows = widgetActionRows;
global.widgetAddActionHtml = widgetAddActionHtml;

const app = express();
const PORT = Number(process.env.PORT || 3000);

// ---------- Trust proxy (opsional) ----------
// Isi `TRUST_PROXY` di `.env` bila aplikasi berada di balik reverse proxy HTTPS
// (mis. `1` untuk satu hop proxy, atau `true`). Tanpa ini `req.secure` selalu false
// di balik proxy, sehingga cookie session `SameSite=None; Secure` tidak pernah dikirim
// (lihat getSessionCookieOptions di system/middleware/session.middleware.js).
function parseTrustProxy(value) {
  const raw = String(value || '').trim();
  if (!raw) return null;
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  if (/^\d+$/.test(raw)) return Number(raw);
  return raw;
}
const trustProxy = parseTrustProxy(process.env.TRUST_PROXY);
if (trustProxy !== null) app.set('trust proxy', trustProxy);

// ---------- View engine (EJS) ----------
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'themes', 'view'));

// ---------- Security & parser middleware ----------
// CSP sengaja dinonaktifkan (`contentSecurityPolicy: false`) agar view bebas memuat aset
// dari CDN eksternal apa pun (Bootstrap, Editor.js, font, gambar, iframe embed) tanpa
// perlu memasukkan URL satu per satu ke allowlist. Tidak ada <meta> CSP di view.
// Header keamanan helmet lainnya (X-Content-Type-Options, Referrer-Policy, HSTS, dsb.)
// tetap aktif, kecuali `frameguard` (`X-Frame-Options: SAMEORIGIN`): website ini memang
// ditampilkan di dalam <iframe> oleh layar Home CMS Angular yang berjalan di origin lain
// (dev: http://localhost:4200), sehingga pembingkaian diatur lewat CSP `frame-ancestors`
// di bawah. Bila `frameguard` dibiarkan aktif, browser memblokir iframe CMS tersebut.
// Catatan bila nanti CSP diaktifkan lagi: Editor.js menyuntikkan <style> saat runtime
// (vite-plugin-css-injected-by-js) dan tool `embed` memerlukan iframe eksternal.
app.use(helmet({ contentSecurityPolicy: false, frameguard: false }));

// CSP `frame-ancestors` (pengganti X-Frame-Options): mengatur origin mana yang boleh
// membingkai halaman ini di dalam <iframe>. Nilainya dibaca dari `FRAME_ANCESTORS` di `.env`:
// - kosong atau `*` (default) -> header CSP TIDAK dikirim sama sekali, sehingga halaman boleh
//   dibingkai oleh halaman luar mana pun, termasuk halaman lokal `file://` (origin `null`)
//   yang tidak bisa dicocokkan oleh wildcard `*` CSP. `frameguard` sudah dimatikan di atas,
//   jadi tidak ada `X-Frame-Options` yang memblokir.
// - daftar origin dipisah spasi -> hanya origin itu yang boleh membingkai, mis.
//   FRAME_ANCESTORS="'self' http://localhost:4200 https://cms.example.com" (pakai ini bila
//   website hanya boleh tampil di CMS, mis. di production).
// - `none` -> `frame-ancestors 'none'` (tidak boleh dibingkai sama sekali).
const frameAncestorsRaw = String(process.env.FRAME_ANCESTORS || '').trim();
const frameAncestors =
  frameAncestorsRaw === 'none' ? "'none'" : frameAncestorsRaw === '*' ? '' : frameAncestorsRaw;
if (frameAncestors) {
  app.use((req, res, next) => {
    res.setHeader('Content-Security-Policy', `frame-ancestors ${frameAncestors}`);
    next();
  });
}

// ---------- CORS ----------
// CMS Angular (dev: http://localhost:4200) memanggil REST API dengan
// `withCredentials: true` untuk `POST /api/v1/auth/session`, jadi origin CMS
// harus diizinkan dengan credentials agar cookie session `mirrel9.sid` ikut
// tersimpan. `Access-Control-Allow-Origin` tidak boleh `*` bila credentials
// aktif, sehingga aturannya:
// - origin terdaftar di `CORS_ORIGINS` (pisah koma) atau origin `CMS_URL`
//   -> origin di-refleksikan + `Access-Control-Allow-Credentials: true`;
// - origin lain -> `*` tanpa credentials (perilaku lama, cookie tidak dipakai).
function parseOriginList(value) {
  return String(value || '')
    .split(/[\s,]+/)
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean);
}

const corsCredentialOrigins = parseOriginList(process.env.CORS_ORIGINS);
if (!corsCredentialOrigins.length) {
  corsCredentialOrigins.push(getCmsUrl(), 'http://127.0.0.1:4200');
}

app.use(cors((req, callback) => {
  const origin = req.headers.origin;

  if (origin && corsCredentialOrigins.includes(origin)) {
    return callback(null, { origin: true, credentials: true });
  }

  return callback(null, { origin: '*', credentials: false });
}));

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// Configure session middleware
// Opsi cookie dihitung per request lewat `getSessionCookieOptions(req)`
// (system/middleware/session.middleware.js): `httpOnly`, `sameSite` dari
// `SESSION_COOKIE_SAMESITE` (`lax` default / `strict` / `none`), `secure` saat
// NODE_ENV=production atau HTTPS untuk `none`, `maxAge` dari `SESSION_EXPIRES_HOURS`.
app.use(session({
  name: SESSION_COOKIE_NAME,    // cookie session website (diisi POST /api/v1/auth/session dari CMS)
  secret: process.env.SESSION_SECRET || 'replace-with-a-strong-random-secret',
  resave: false,              // Prevents saving unmodified sessions back to the store
  saveUninitialized: false,   // Prevents creating empty sessions until data is stored
  cookie: (req) => getSessionCookieOptions(req),
}));


// ---------- Static files ----------
// System assets in system/public (editor widget JS/CSS) are served at /system
// only for logged-in users; guests receive 404, except the two files in
// PUBLIC_SYSTEM_ASSETS below (`/styles/drag-and-drop.css`, `/js/cms-editor.js`).
// Since the cms-footer.ejs revision those two are loaded ONLY from the
// login-only `cmsFooter` markup (system/view/admin/partials/cms-footer.ejs,
// `res.locals.cmsFooter` = '' for guests), so guest pages never request them;
// the whitelist below only keeps the URLs reachable. maxAge 0 + ETag keeps
// development assets fresh (the browser always revalidates).
const PUBLIC_SYSTEM_ASSETS = new Set(['/styles/drag-and-drop.css', '/js/cms-editor.js']);
app.use('/system', (req, res, next) => {
  if (PUBLIC_SYSTEM_ASSETS.has(req.path)) return next();
  if (!req.session || !req.session.user) return res.status(404).end();
  return next();
}, express.static(path.join(__dirname, 'system', 'public'), { maxAge: 0 }));
app.use(express.static(path.join(__dirname, 'public'), { maxAge: '1h' }));

// ---------- Global API URL ----------
// Base URL REST API v1 (`const apiUrl`): nilainya harus sama dengan prefix yang
// di-mount di system/router/index.js (`router.use('/api/v1', apiRouter)`).
// - Server-side : `global.apiUrl` -> bisa dipakai tanpa import di server.js,
//                 system/** dan themes/controller/**.
// - View EJS    : dikirim lewat `res.locals.apiUrl` (middleware di bawah) sehingga
//                 view bisa menulis `<%= apiUrl %>`, mis. `<%= apiUrl %>/health`.
// - Browser     : disajikan di `GET /env.js` (lihat route di bawah) dan dimuat oleh
//                 system/view/admin/partials/cms-footer.ejs (login-only, global
//                 cmsFooter) lewat `<script src="/env.js"></script>` yang
//                 mendefinisikan `apiUrl` + `window.apiUrl`.
const apiUrl = '/api/v1';
global.apiUrl = apiUrl;

// ---------- /env.js ----------
// URL http://localhost:3000/env.js -> script JS berisi `const apiUrl = '/api/v1';`
// (dimuat oleh system/view/admin/partials/cms-footer.ejs, login-only, lewat
// <script src="/env.js"></script>; bisa juga dipanggil dari frontend lain). Nilainya diambil dari `const apiUrl`
// di atas, jadi server-side dan browser memakai satu sumber yang sama.
// Cache-Control no-store: perubahan `apiUrl` langsung terpakai tanpa hard refresh.
app.get('/env.js', (req, res) => {
  res.type('application/javascript');
  res.set('Cache-Control', 'no-store');
  // Literal single-quote agar isi file persis: const apiUrl = '/api/v1';
  const apiUrlLiteral = `'${String(apiUrl).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
  res.send([
    '// env.js - base URL REST API global (sumber: server.js)',
    `const apiUrl = ${apiUrlLiteral};`,
    'window.apiUrl = apiUrl;',
    ''
  ].join('\n'));
});

// ---------- cms-footer partial (Quill/editor assets) ----------
// `system/view/admin/partials/cms-footer.ejs` hanya markup statis (tanpa locals),
// jadi dirender sekali saat startup. `res.locals.cmsFooter` (middleware di bawah)
// mengirim markup itu ke request yang login dan '' ke tamu, sehingga menjadi
// variabel global view seperti `login`: view EJS mana pun bisa menulis
// `<%- cmsFooter %>` tanpa pembungkus `if (login)`. Restart server setelah
// mengubah isi partial tersebut.
const CMS_FOOTER_PARTIAL = path.join(
  __dirname, 'system', 'view', 'admin', 'partials', 'cms-footer.ejs'
);
let cmsFooterHtml = '';
try {
  cmsFooterHtml = ejs.render(fs.readFileSync(CMS_FOOTER_PARTIAL, 'utf8'), {}, {
    filename: CMS_FOOTER_PARTIAL,
  });
} catch (error) {
  console.warn(`[APP] Failed to render cms-footer partial: ${error.message}`);
}

// ---------- Global variables shared with every EJS view ----------
app.use((req, res, next) => {
  res.locals.currentPath = req.path;
  res.locals.year = new Date().getFullYear();
  res.locals.appName = 'MIRREL 9';
  res.locals.formatDate = formatDate;
  res.locals.truncate = truncate;
  res.locals.plainText = cleanText;
  res.locals.pageHref = pageHref;
  res.locals.postHref = postHref;
  // Base URL REST API global (`const apiUrl` di atas): view bisa memakai
  // `<%= apiUrl %>` untuk membentuk link endpoint API.
  res.locals.apiUrl = apiUrl;
  // Origin CMS Angular (system/helper/cms.js): view bisa memakai `<%= cmsUrl %>/home`
  // untuk link ke dashboard CMS. Login/logout website tetap lewat `/login` dan `/logout`.
  res.locals.cmsUrl = getCmsUrl();
  // Status login global untuk semua view EJS: true bila session login aktif.
  res.locals.login = Boolean(req.session && req.session.user);
  // Aset editor (Quill, Packery/Draggabilly, cms-editor.js) hanya perlu saat
  // login: markup `cms-footer` untuk session login aktif, '' untuk tamu.
  // Global seperti `login`, jadi view mana pun bisa mencetak `<%- cmsFooter %>`.
  res.locals.cmsFooter = res.locals.login ? cmsFooterHtml : '';
  next();
});

// javascript global variable for forntend browser scripts (window.apiUrl) is set in themes/view/partials/head.ejs
// Source: `const apiUrl = '/api/v1'` di atas -> `global.apiUrl` (server) dan
// `res.locals.apiUrl` (view EJS) -> `<script>window.apiUrl = ...` di head.ejs.


// ---------- Database installation wizard (self-contained, all code lives in install/) ----------
app.use('/install', installRouter);

// ---------- Application routes ----------
app.use(router);

// ---------- 404 & error handler ----------
app.use(notFoundHandler);
app.use(errorHandler);

const server = app.listen(PORT, () => {
  console.log(`[APP] CMS MIRREL 9 is running at http://localhost:${PORT}`);
  console.log(`[API] Health check: http://localhost:${PORT}/api/v1/health`);
  console.log(`[INSTALL] Database installation wizard: http://localhost:${PORT}/install`);
  console.log(
    frameAncestors
      ? `[APP] Iframe framing: ${frameAncestors} (CSP frame-ancestors)`
      : '[APP] Iframe framing: any origin (no CSP frame-ancestors header)'
  );
});

server.on('error', (error) => {
  if (error.code === 'EADDRINUSE') {
    console.error(`[APP] Port ${PORT} is already in use. Change PORT in the .env file and run the server again.`);
    process.exit(1);
  }

  console.error('[APP] Failed to start the server:', error);
  process.exit(1);
});

// Check the database connection without blocking startup
db.testConnection()
  .then(() => console.log('[DB] Database connection established'))
  .catch((error) => {
    console.warn(`[DB] Database is not ready yet (${error.code || error.message}).`);
    console.warn(`[DB] Open http://localhost:${PORT}/install to use the installation wizard, or run "npm run db:setup".`);
  });

// ---------- Graceful shutdown ----------
function shutdown(signal) {
  console.log(`\n[APP] Received ${signal}, shutting down the server...`);

  server.close(async () => {
    try {
      await db.closePool();
      console.log('[DB] Connection pool closed');
    } catch (error) {
      console.error('[DB] Failed to close the connection pool:', error.message);
    }
    process.exit(0);
  });

  setTimeout(() => process.exit(1), 10000).unref();
}

['SIGINT', 'SIGTERM'].forEach((signal) => process.on(signal, () => shutdown(signal)));

module.exports = app;
