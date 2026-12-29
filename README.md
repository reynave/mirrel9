# CMS MIRREL 9

Starter website **Express 5 + EJS + MySQL** dengan REST API dan halaman server-side rendering.
Semua kode inti berada di folder **`system/`** dan mengikuti alur **router -> controller -> model**,
dengan folder `system/helper` untuk fungsi bantu. Template EJS website ada di **`themes/view/`** dan
controller tema (variable custom per view) ada di **`themes/controller/`**.

Aturan edit singkat: folder `system/` **jangan diubah** kecuali memang sedang mengerjakan logika
inti; perubahan tampilan cukup di `themes/view/`, variable/query custom view di `themes/controller/`,
styling di `public/assets/`, dan konfigurasi di `.env`.

Arsitektur konten mengikuti pola WordPress sederhana:

- `pages` = navigator/struktur menu (nama, url, tema, metadata SEO, hirarki `pagesId`).
- `post` = konten yang menempel pada satu halaman lewat relasi **`pages.id = post.pagesId` (1 to many)**.
- Tabel `articles` sudah **dihapus** dan tidak dipakai lagi.

## Struktur folder

```
server/
├── server.js                 # Bootstrap Express (EJS, helmet, cors, static, router, error handler, global apiUrl)
├── .env / .env.example       # Konfigurasi port, database, JWT, dan session
├── doc/                      # Dokumentasi (agent-server.md, folder.md)
├── install/                  # Wizard instalasi database; boleh dihapus setelah instalasi selesai
│   ├── index.js              # Router /install: langkah 1-3, CSRF, sesi in-memory
│   ├── lib/                  # database, env-file, validation, store, demo-content
│   ├── views/                # step-database, step-admin, step-finish, locked, disabled, error
│   └── public/install.css    # Styling wizard (mandiri, bukan public/assets/style.css)
├── system/                   # KODE INTI (DO NOT EDIT)
│   ├── controller/
│   │   ├── api/              # health, auth, page, post, widget, cms, upload (JSON)
│   │   └── web/              # page (landing `/` + detail), post (list/detail), auth (login)
│   ├── database/
│   │   ├── schema.sql        # DDL tabel users_group, users, pages, post, label, widget & clipboard
│   │   └── setup.js          # Migrasi + seed data demo (npm run db:setup)
│   ├── helper/
│   │   ├── asyncHandler.js   # Wrapper handler async
│   │   ├── httpError.js      # Error dengan status HTTP
│   │   ├── response.js       # Format response { success, message, data, meta }
│   │   ├── jwt.js            # Sign & verify JWT
│   │   ├── password.js       # Hash & compare password (bcryptjs)
│   │   ├── sanitize.js       # Sanitasi HTML/teks (sanitize-html)
│   │   ├── slug.js           # slugify + slug unik
│   │   ├── pagination.js     # Parsing page/limit + meta
│   │   ├── navigation.js     # Menu/breadcrumb + pageHref & postHref (URL publik)
│   │   ├── label.js          # Ambil label tabel `label` (context.label)
│   │   ├── post.js           # Ambil satu/banyak post (context.post, context.post.all)
│   │   ├── widget.js         # Ambil widget per category (context.widgets)
│   │   ├── theme.js          # Resolusi template pages.themes + pemuat theme controller
│   │   └── format.js         # Format tanggal & potong teks untuk view
│   ├── middleware/
│   │   ├── auth.middleware.js    # authenticate, authenticateSessionOrToken, optionalAuthenticate, authorize(role)
│   │   ├── session.middleware.js # loadSessionUser, requireSessionUser (login web)
│   │   ├── navigation.middleware.js # res.locals.navigation untuk semua view web
│   │   ├── validate.middleware.js   # Output express-validator -> error 422
│   │   ├── upload.middleware.js     # Upload gambar clipboard (multer memoryStorage, field `image`, maks 5 MB)
│   │   └── error.middleware.js      # Handler 404 & error terpusat
│   ├── model/
│   │   ├── db.js             # Connection pool mysql2
│   │   ├── user.model.js     # Query tabel users
│   │   ├── page.model.js     # Query tabel pages (navigator + slug/url publik)
│   │   ├── post.model.js     # Query tabel post (konten di dalam halaman + pageSlug)
│   │   ├── label.model.js    # Query tabel label (teks/label UI)
│   │   ├── widget.model.js   # Query tabel widget (widget global/halaman + pageSlug)
│   │   ├── cms.model.js      # Registry tabel CMS (post/widget/label) untuk editor HTML
│   │   └── clipboard.model.js # Query tabel clipboard (catatan upload gambar clipboard editor)
│   ├── router/
│   │   ├── index.js          # Mount /api/v1 dan halaman web
│   │   ├── api/              # index, health, auth, page, post, widget, cms, upload router
│   │   └── web/              # index + auth.router.js (/login redirect ke CMS, /logout)
│   ├── validation/
│   │   ├── page.validation.js  # Aturan express-validator endpoint /pages
│   │   ├── post.validation.js  # Aturan express-validator endpoint /posts
│   │   ├── widget.validation.js # Aturan express-validator endpoint /widgets
│   │   ├── cms.validation.js   # Aturan express-validator endpoint /cms (editor HTML)
│   │   └── upload.validation.js # Aturan express-validator upload clipboard (tableName/tableField/tableId)
│   ├── public/               # Aset internal sistem (hanya login di /system; tag-nya dicetak cms-footer.ejs)
│   │   ├── js/cms-editor.js # Jembatan preview <iframe> CMS + init admin CMS editors + drag & drop grid + Add/Delete Widget
│   │   ├── styles/quill-editor-custom.css # CSS widget editor
│   │   ├── styles/drag-and-drop.css   # CSS grid widget drag & drop (.row.grid/.grid-item + pill .mirrel9-drag-handle/.mirrel9-delete-handle/.mirrel9-edit-button)
│   │   └── README.md         # Penjelasan aset internal sistem
│   └── view/
│       └── admin/partials/  # Partial internal (jangan diedit user)
│           ├── quill-editor.ejs  # Widget Quill toolbar lengkap (post.content, dirender asLogin)
│           ├── contenteditable.ejs # Widget inline contenteditable (title + h1..h6, dirender asLogin)
│           ├── cms-footer.ejs  # Login-only: cms-editor.js + drag-and-drop.css + /env.js + CDN Quill/Packery/Draggabilly (server.js -> res.locals.cmsFooter)
│           └── README.md         # Penjelasan isi folder partial internal
├── themes/
│   ├── controller/           # Controller tema (boleh diedit): variable custom per view
│   │   ├── home.controller.js    # Untuk themes/view/home.ejs
│   │   ├── pages.controller.js   # Untuk themes/view/pages.ejs
│   │   └── posts.controller.js   # Untuk themes/view/posts.ejs
│   └── view/                 # Template EJS website (boleh diedit)
│       ├── home.ejs          # Fallback landing page + tema contoh (pages.themes = home)
│       ├── pages.ejs         # Template global halaman (landing page + /<slug>)
│       ├── posts.ejs         # Template global post: daftar (/post) + detail (/post/:slug, /<pageSlug>/<postSlug>)
│       ├── partials/         # head, navbar, footer (sengaja hanya 3)
│       └── error/404.ejs,500.ejs # Halaman error
└── public/
    ├── assets/
    │   └── style.css            # Styling seluruh halaman
    ├── upload/               # File upload (contoh: photo.jpg)
    │   └── clipboard/        # Gambar hasil paste editor Quill (runtime, di-ignore git; simpan README.md)
    └── admin.spa/index.html  # Placeholder 0 byte (disajikan static middleware)
```

Tag CDN Quill (CSS Snow + JS core + SRI), link CSS widget `/system/styles/quill-editor-custom.css`,
`/system/js/cms-editor.js?v=<n>` (`defer`), link `/system/styles/drag-and-drop.css`, dan script
`/env.js` semuanya ada di `system/view/admin/partials/cms-footer.ejs` (login-only).
`server.js` merender partial itu sekali saat startup lalu mengirimnya lewat `res.locals.cmsFooter`
(markup saat `login = true`, `''` untuk tamu), jadi view mana pun cukup mencetak `<%- cmsFooter %>`
di akhir `<body>` (`themes/view/posts.ejs`, `themes/view/pages.ejs`, `themes/view/home.ejs`).
Tamu tidak memuat aset editor apa pun: `themes/view/partials/head.ejs` sekarang hanya memuat
Bootstrap CSS + `/assets/style.css` (tidak lagi memuat `cms-editor.js`, `drag-and-drop.css`, maupun
`/env.js`). Aturan: `/system/js/cms-editor.js` WAJIB berada di folder system
(`system/public/js/`, disajikan di `/system/js/...`) dan hanya dimuat/diakses saat login; jangan
pindahkan ke `public/` atau ke `head.ejs`. File JS/CSS widget lain ada di `system/public/` dan
disajikan oleh `server.js` di `/system/...` hanya saat session login aktif (tamu mendapat 404),
kecuali dua file di `PUBLIC_SYSTEM_ASSETS` (`/styles/drag-and-drop.css` dan `/js/cms-editor.js`;
URL keduanya masih bisa di-fetch langsung oleh tamu, tapi tag `<link>`/`<script>`-nya sudah
login-only lewat `cms-footer.ejs`); lihat `system/public/README.md`. Semua partial di
`system/view/admin/partials/` adalah file internal system (jangan diedit/dipindah oleh user);
lihat `system/view/admin/partials/README.md` untuk penjelasannya.

## Persiapan

```bash
cd server
npm install

# 1. Sesuaikan kredensial database pada .env (default: root tanpa password)
# 2. Buat database + tabel + data demo
npm run db:setup

# 3. Jalankan server
npm run dev      # nodemon
npm start        # production
```

Buka `http://localhost:3000`.

`npm run db:setup` menjalankan `system/database/schema.sql` lalu membuat data demo **tanpa menghapus**
data yang sudah ada: 2 user (admin/editor), 3 halaman (`beranda`, `berita`, `tentang-kami`), dan
4 post yang menempel ke halaman tersebut. Tabel `articles` tidak dibuat lagi; tabel `widget` dibuat
tetapi dibiarkan kosong (tanpa seed). Nama database mengikuti `DB_NAME` di `.env` (default `cms_mirrel9`).

Script ini juga menyelaraskan database lama: kolom `pages.slug`, `pages.href`,
`pages.hrefTargetBlank` dan unique index `pages.slug` ditambahkan otomatis bila belum ada, jadi
database hasil dump MIRREL versi sebelumnya cukup dijalankan sekali `npm run db:setup`.

## Wizard instalasi database (`/install`)

Selain CLI `npm run db:setup`, database bisa disiapkan lewat browser:

1. Jalankan server: `npm run dev`
2. Buka `http://localhost:3000/install`
3. **Langkah 1 - Koneksi database:** isi host, port, user, password, dan nama database.
   Tombol **Uji Koneksi** hanya mengetes koneksi; tombol **Buat Database & Lanjut** akan membuat
   database (bila belum ada) lalu menjalankan `system/database/schema.sql`.
4. **Langkah 2 - Akun administrator:** isi nama, email, dan password admin. Centang opsi data contoh
   untuk menambah 1 akun editor + 3 halaman + 4 post demo.
5. **Langkah 3 - Selesai:** ringkasan instalasi. Wizard menulis `.env` (termasuk `JWT_SECRET` dan
   `SESSION_SECRET` baru) dan penanda `install/installed.lock`.

Catatan wizard:

- Seluruh kode wizard berada di `server/install/` (router, view EJS, CSS, dan helper). Tidak ada
  controller atau view tambahan di `system/controller/` maupun `themes/view/`; `server.js` hanya memasangnya
  dengan `app.use('/install', require('./install'))`.
- Jika `install/installed.lock` sudah ada, `/install` menampilkan halaman terkunci. Hapus file tersebut
  atau buka `/install?force=1` untuk instalasi ulang (skema dijalankan ulang, data lama tidak dihapus).
- Wizard otomatis nonaktif saat `NODE_ENV=production`. Hapus folder `install/` setelah deploy production.
- Restart server setelah instalasi agar nilai `.env` yang baru dipakai.

Variabel `.env` yang dipakai:

| Variabel | Default | Keterangan |
| --- | --- | --- |
| `PORT` | `3000` | Port HTTP server |
| `DB_HOST` / `DB_PORT` | `127.0.0.1` / `3306` | Lokasi MySQL/MariaDB |
| `DB_USER` / `DB_PASSWORD` | `root` / (kosong) | Kredensial database |
| `DB_NAME` | `cms_mirrel9` | Nama database |
| `JWT_SECRET` | - | **Wajib diganti** sebelum production (API) |
| `JWT_EXPIRES_IN` | `7d` | Masa berlaku token JWT |
| `SESSION_SECRET` | - | **Wajib diganti** sebelum production (session login web) |
| `SESSION_COOKIE_NAME` | `mirrel9.sid` | Nama cookie session website |
| `SESSION_EXPIRES_HOURS` | `168` | Umur login session website dalam **jam** (168 jam = 7 hari = `JWT_EXPIRES_IN=7d`; samakan dengan `JWT_EXPIRES_IN`) |
| `SESSION_COOKIE_SAMESITE` | `lax` | `SameSite` cookie session login: `lax` \| `strict` \| `none`; `none` = `SameSite=None; Secure` saat HTTPS agar login jalan di `<iframe>` lintas-site (HTTP biasa otomatis fallback ke `lax`) |
| `TRUST_PROXY` | - | Opsional, nilai `app.set('trust proxy', ...)` (mis. `1` untuk satu hop) bila di balik reverse proxy HTTPS; tanpa ini `req.secure` false dan cookie `SameSite=None; Secure` tidak dikirim |
| `FRAME_ANCESTORS` | `*` | Origin yang boleh membingkai website (CSP `frame-ancestors`): `*`/kosong = semua origin tanpa header CSP, `none` = tidak boleh, atau daftar origin dipisah spasi |
| `CMS_URL` | `http://localhost:4200` | Origin CMS Angular (tanpa slash akhir): tujuan redirect `GET /login`, `POST /logout`, dan `requireSessionUser`, sekaligus origin yang diizinkan memanggil REST API dengan credentials. Isi dengan origin CMS saat production |
| `CORS_ORIGINS` | origin `CMS_URL` + `http://127.0.0.1:4200` | Daftar origin (pisah koma) yang boleh memanggil REST API dengan credentials (`Access-Control-Allow-Credentials: true`) agar cookie session website tersimpan; origin lain tetap dapat `*` tanpa credentials |

Akun demo hasil `npm run db:setup`:

| Role | Email | Password |
| --- | --- | --- |
| admin | `admin@mirrel9.local` | `Admin#12345` |
| editor | `editor@mirrel9.local` | `Editor#12345` |

## Halaman website (EJS)

| URL | View | Keterangan |
| --- | --- | --- |
| `GET /` | `themes/view/<pages.themes>.ejs`, default `themes/view/pages.ejs` | Halaman dengan `pages.landingPage = 1` beserta post miliknya via `system/controller/web/web.controller.js` (`landing` -> `renderPage`); fallback `themes/view/home.ejs` bila belum ada landing page; `?data=json` mengembalikan locals sebagai JSON |
| `GET /:pageSlug` | `themes/view/<pages.themes>.ejs`, default `themes/view/pages.ejs` | Halaman navigator dari `pages.slug` (`/berita`, `/tentang-kami`) + post milik halaman; `?data=json` mengembalikan locals sebagai JSON |
| `GET /:pageSlug/:postSlug` | `themes/view/posts.ejs` | Detail post di dalam halaman, mis. `/berita/panduan-cepat-rest-api-dengan-jwt`; post wajib milik halaman tersebut |
| `GET /post` | `themes/view/posts.ejs` | Daftar semua post, pencarian (`?search=`), pagination (`?page=`) |
| `GET /post/:slug` | `themes/view/posts.ejs` | Detail post lewat URL umum (tetap dipertahankan) |
| `GET /p/:url` | - | Redirect `301` ke `/<slug>` (kompatibilitas kolom `pages.url` lama) |
| `GET /artikel`, `/artikel/:slug` | - | Redirect `301` ke `/post` (kompatibilitas url lama) |
| `GET /login` | - | Redirect `302` ke `<CMS_URL>/login` (login website satu pintu di CMS Angular; tidak ada form login EJS) |
| `POST /logout` | - | Hapus session + cookie `mirrel9.sid`, lalu redirect `302` ke `<CMS_URL>/logout` (layar logout CMS juga menghapus JWT di browser) |

Menu website dibangun dari tabel `pages` (`status = 1`, `presence = 1`) oleh
`system/middleware/navigation.middleware.js`; halaman `landingPage = 1` dilewati karena brand sudah
mengarah ke `/`. Middleware menyimpan baris flat di `res.locals.navigationRows` dan tree-nya di
`res.locals.navigation`, lalu `web.controller.renderPage` mengirim `navigation` (tree) bersama
`page`, `posts`, `breadcrumb`, `children`, dan `pagination` dalam **satu objek locals** — view
cukup membaca locals tersebut dan tidak query/ambil data dari tempat lain. Karena middleware sudah
mengambil barisnya, halaman `pages` tidak melakukan query `pages` kedua. Jika database belum siap,
halaman welcome tetap tampil dan menampilkan panduan `npm run db:setup`.

Template halaman mengikuti kolom `pages.themes`: `home` memakai `themes/view/home.ejs`, nilai lain
memakai `themes/view/<themes>.ejs`, sedangkan nilai kosong, `default`, atau tema yang filenya tidak ada
memakai `themes/view/pages.ejs` sebagai template default halaman. Landing page `/` mengikuti aturan yang
sama karena dirender lewat `system/controller/web/web.controller.js` (`renderPage`). Resolusi tema ada
di `system/helper/theme.js`; nama tema dibatasi huruf/angka/`-`/`_` sehingga tidak bisa menunjuk file di
luar folder `themes/view/`.

### Theme controller (variable custom per view)

Setiap view punya controller tema sendiri di `themes/controller/` yang boleh diedit user:

| View | Theme controller | Variable bawaan dari system |
| --- | --- | --- |
| `themes/view/home.ejs` | `themes/controller/home.controller.js` | `title`, `databaseError`, `navigation`, `posts` (pada landing page juga tersedia `page`, `theme`, `breadcrumb`, `children`, `pagination`) |
| `themes/view/pages.ejs` | `themes/controller/pages.controller.js` | `title`, `page`, `theme`, `databaseError`, `navigation`, `posts`, `breadcrumb`, `children`, `pagination` |
| `themes/view/posts.ejs` | `themes/controller/posts.controller.js` | `title`, `post`, `posts`, `page`, `related`, `search`, `category`, `pagination`, `navigation`, `login` |

Cara kerjanya: system menyiapkan locals bawaan -> memanggil `themes/controller/<view>.controller.js`
sesuai nama view -> menggabungkan object yang dikembalikan controller ke locals -> render EJS
(atau `res.json` untuk `?data=json` pada `/` dan `/<slug>`). Kalau file controller tidak ada,
system tetap berjalan dengan locals bawaan.

Bentuk file controller:

```js
module.exports = async function pagesController(locals, context) {
  const { title, page, posts } = locals;
  const rows = await context.db.query(
    'SELECT COUNT(*) AS total FROM `post` WHERE `pagesId` = ? AND `status` = 1',
    [page ? page.id : 0],
  );

  return { title, page, posts, totalPagePosts: Number(rows[0] ? rows[0].total : 0) };
};
```

- `locals` berisi variable bawaan system yang sudah dipakai view.
- `context` menyediakan `req`, `res`, `params`, `query`, `db` (`db.query(sql, params)`),
  `label`, `post`, `widgets`, `models` (`label`, `page`, `post`, `user`, `widget`), dan
  `helpers` (`format`, `sanitize`, `slug`, `pagination`, `navigation`, `label`, `post`, `widgets`).
- Label dari tabel `label` (kolom `name` -> `content`) bisa diambil sesederhana
  `const siteName = await context.label('site_name', 'MIRREL 9');`. Bila baris `site_name`
  belum ada, helper otomatis meng-insert `name = 'site_name'` dengan `content = 'MIRREL 9'`;
  bila argumen kedua kosong/tidak diisi (`context.label('site_name')`), `content` diisi
  `'site_name'`. Baris yang sudah ada tapi `content`-nya kosong akan diisi nilai default itu
  (isi yang sudah ada tidak ditimpa). Saat database belum siap, nilai default dikembalikan
  tanpa insert. Untuk data lengkap gunakan `context.label.row('site_name')`
  (`{ id, name, content, href }`) atau `context.label.all()` (`{ name: content }`).
- Post diambil dengan `const post = await context.post('sampel_post');` -> satu object post.
  Key diperlakukan sebagai slug URL: slug persis dicari dulu, lalu `slugify(key)` (mis.
  `sampel_post` -> `sampel-post`). Bila belum ada, helper otomatis meng-insert post default
  (`slug` URL tersebut, `title` = key, `h1` = title, `status` = 1, `pagesId` = 0) lalu
  mengembalikan barisnya. Angka berarti `post.id`; opsi `{ by: 'slug' | 'category' | 'id',
  status, pagesId }` tersedia (mode `id`/`category` hanya membaca). Default hanya post aktif
  (`status = 1`); kirim `{ status: null }` untuk semua status. Bila database belum siap -> `null`.
  Untuk banyak post gunakan `const daftar = await context.post.all({ limit: 6 })`
  (array, `[]` saat database bermasalah).
- Widget diambil dengan `const widgets = await context.widgets('categories');` -> array widget
  aktif (`status = 1`) pada kolom `category` (`WHERE category = ?`), urut `sorting` lalu `id`.
  Bila category non-kosong belum punya widget, helper otomatis meng-insert satu widget default
  (`title` = category, `h1` = title, `status` = 1, `sorting` = 999) lalu mengembalikan array
  berisi baris tersebut. Category kosong berarti semua widget aktif; opsi `{ status, pagesId }`
  bisa dipakai (widget `pagesId IS NULL` ikut sebagai widget global). Bila database belum siap
  -> `[]`.
- Return object digabung ke locals (boleh menimpa nilai bawaan, mis. `title`).
- Tema halaman baru (`pages.themes = promo`): buat `themes/view/promo.ejs` dan opsional
  `themes/controller/promo.controller.js` dengan pola yang sama.
- View EJS tetap tidak boleh query database; taruh query di theme controller. Controller tema
  berjalan di server (percayai seperti kode backend lain); di luar `NODE_ENV=production` file
  controller di-reload per request sehingga perubahan langsung terpakai.

Untuk melihat data mentah, tambahkan `?data=json` pada halaman mana pun (mis.
`/?data=json`, `/berita?data=json&page=1`, `/berita/tips-menulis-konten-yang-mudah-dibaca?data=json`,
`/post?data=json`): response berisi locals halaman sebagai JSON tanpa merender EJS — halaman
navigator (`/`, `/<slug>`) mengirim `title`, `page`, `theme`, `databaseError`, `navigation`,
`posts`, `breadcrumb`, `children`, `pagination`; halaman post (`/<pageSlug>/<postSlug>`,
`/post`, `/post/:slug`) mengirim `title`, `navigation`, `post`, `posts`, `page`, `related`,
`search`, `category`, `pagination`. Error 404/500 juga dibalas JSON bila `?data=json` dikirim
(lihat `system/helper/request.js`).

Slug yang dipakai router sehingga tidak boleh dipakai halaman: `post`, `artikel`, `p`, `login`,
`logout`, `install`, `api`, dan `assets`. Pencocokan `pages.slug` mengikuti collation
`utf8mb4_general_ci` (tidak case-sensitive), jadi `/tentang-kami` tetap menemukan slug
`tentang-Kami`.

## Login website (session)

Halaman website memakai **session**, bukan JWT (JWT tetap dipakai `/api/v1`). Login website
**satu pintu di CMS Angular** (`mirrel9-cms-ng21`): tidak ada form login EJS lagi.

```
GET    /login                  -> system/controller/web/auth.controller.js redirectToLogin
                                  -> 302 <CMS_URL>/login
POST   /logout                 -> destroySession (req.session.destroy + clearCookie)
                                  -> 302 <CMS_URL>/logout
POST   /api/v1/auth/session    -> authenticate (Bearer JWT) -> storeSessionUser()
                                  -> req.session.regenerate()
                                  -> req.session.user = { id, name, email, role, loginAt }
DELETE /api/v1/auth/session    -> destroySession() (dipanggil layar logout CMS, token tidak wajib)
requireSessionUser             -> tamu dialihkan ke <CMS_URL>/login
```

Alurnya: user login di layar login CMS Angular (`<CMS_URL>/login`) -> `POST /api/v1/auth/login`
(JWT) -> CMS memanggil `POST /api/v1/auth/session` dengan Bearer token dan `withCredentials: true`
-> server menyimpan `req.session.user` + mengirim cookie `mirrel9.sid` -> halaman EJS tahu user
sudah login. Origin CMS harus terdaftar di `CMS_URL` / `CORS_ORIGINS` supaya browser mau
menyimpan cookie tersebut. Semua panggilan session dari CMS bersifat *best-effort*: gagal pun
login/logout CMS tetap jalan (interceptor CMS mengecualikan `/auth/session` dari redirect 401).
URL CMS diambil dari `system/helper/cms.js` (`getCmsUrl()`, `getCmsLoginUrl()`,
`getCmsLogoutUrl()`); `res.locals.cmsUrl` tetap tersedia sebagai global EJS, tetapi navbar
website tidak lagi menampilkan tautan Sign in / Sign out maupun tautan ke `<%= cmsUrl %>/home`.

Session disetel di `server.js` (`express-session`, cookie `mirrel9.sid`, `httpOnly`,
`sameSite` dari `SESSION_COOKIE_SAMESITE` di `.env` (`lax` default / `strict` / `none`), umur
`getSessionMaxAgeMs()` dari `.env` `SESSION_EXPIRES_HOURS` dalam jam, default 168 jam = 7 hari agar
sama dengan `JWT_EXPIRES_IN=7d`). Opsi cookie dihitung per request oleh
`getSessionCookieOptions(req)` di `system/middleware/session.middleware.js`:
- `lax`/`strict`: `secure` aktif hanya saat `NODE_ENV=production`.
- `none`: cookie menjadi `SameSite=None; Secure` saat request HTTPS (`req.secure`), sehingga login
  ikut bekerja di dalam `<iframe>` lintas-site. Di HTTP biasa `express-session` menolak mengirim
  cookie `Secure` (tidak ada `Set-Cookie`), jadi opsi otomatis jatuh ke `SameSite=Lax` tanpa `Secure`
  agar login halaman normal tetap jalan; login iframe lintas-site baru aktif lewat HTTPS.
  Bila TLS diterminasi reverse proxy, isi `TRUST_PROXY` di `.env` (mis. `1`) supaya `req.secure`
  bernilai `true`.
`POST /logout` memakai opsi cookie yang sama (tanpa `maxAge`) saat `clearCookie`.
`system/middleware/session.middleware.js`
menyalin `req.session.user` ke `res.locals.sessionUser` supaya view EJS bisa membaca data user
tanpa mengubah controller. `partials/navbar.ejs` sengaja tidak menampilkan kontrol Sign in /
Sign out karena login/logout sepenuhnya di CMS Angular. `server.js` juga mengisi
`res.locals.login` (boolean: `true` bila `req.session.user` ada, `false` bila tamu), jadi semua
view EJS bisa memakai `login` sebagai status login global (dipakai `posts.ejs` / `pages.ejs` untuk
editor Quill). Middleware yang sama mengisi `res.locals.cmsFooter`: markup
`system/view/admin/partials/cms-footer.ejs` saat login aktif, `''` untuk tamu, sehingga view EJS
mana pun bisa mencetak `<%- cmsFooter %>` tanpa `if (login)`.

Base URL REST API global didefinisikan di `server.js`: `const apiUrl = '/api/v1'`, sama dengan prefix
yang di-mount di `system/router/index.js` (`router.use('/api/v1', apiRouter)`). Nilainya tersedia
sebagai `global.apiUrl` (bisa dipakai tanpa import di `server.js`, `system/**`, dan
`themes/controller/**`), dikirim ke semua view EJS lewat `res.locals.apiUrl` (view cukup menulis
`<%= apiUrl %>`, mis. `<%= apiUrl %>/health`), dan disajikan sebagai script browser di
`http://localhost:3000/env.js` (route `GET /env.js` di `server.js`, isi `const apiUrl = '/api/v1';`
+ `window.apiUrl = apiUrl;`, `Cache-Control: no-store`) yang dimuat oleh
`system/view/admin/partials/cms-footer.ejs` (login-only, lewat global `cmsFooter`) dengan
`<script src="/env.js"></script>`. Script browser bisa memakai
`apiUrl` atau `window.apiUrl`, mis. `fetch(`${window.apiUrl}/health`)`. Ubah `const apiUrl` di
`server.js` bila REST API berada di origin lain, mis. `http://localhost:3000/api/v1`; isi `/env.js`
ikut berubah otomatis.

Halaman detail post (`themes/view/posts.ejs`) memuat **Quill 2.0.3** langsung dari CDN jsDelivr:
CSS Snow + JS core (versi dipin + SRI `integrity`), link CSS widget
`/system/styles/quill-editor-custom.css` (gaya class `.editor-widget`, `.editor-shell`,
`.editor-actions`, `.editor-status`, `.editor-output` milik `quill-editor.ejs` serta
`.post-inline-widget`, `.post-inline-editor`, `.post-inline-status` milik `contenteditable.ejs`),
link CSS drag & drop `/system/styles/drag-and-drop.css` (untuk grid widget `.row.grid` +
`.col-* .grid-item` + `.mirrel9-drag-handle` di `themes/view/pages.ejs`) ada di
`system/view/admin/partials/cms-footer.ejs`, yang dikirim ke view lewat variabel global `cmsFooter`
(markup hanya saat `login`, `''` untuk tamu) dan dicetak di akhir `posts.ejs`. Script
`/system/js/cms-editor.js?v=<n>` (`defer`) ikut dicetak `cms-footer.ejs` (login-only; jembatan
preview `<iframe>` CMS aktif untuk session login), begitu juga `/env.js`. CSS widget itu memakai variabel `:root` dari `public/assets/style.css` (dengan
fallback), jadi gaya editor sama di semua tema tanpa perlu menyalin rules-nya ke `style.css`.
Field post yang menjadi editor diatur oleh function global `asLogin(dataReturn)`
(`system/helper/editor.js`, didaftarkan ke `global.asLogin` di `server.js` dan tersedia juga
sebagai `context.asLogin`). Function global lain dari file yang sama: `asLoginWidgets`
(`global.asLoginWidgets`), `widgetActionHtml` (`global.widgetActionHtml`, markup kartu widget
login-only: handle drag + badge Delete + tombol Edit), `widgetActionRows`
(`global.widgetActionRows`, menempelkan properti `action` ke array widget; sudah otomatis
lewat `context.widgets(...)` / `context.getWidget(...)`) dan `widgetAddActionHtml`
(`global.widgetAddActionHtml`, markup bar **Add Widget** login-only: tombol
`[data-mirrel-action="add-widget"]` + `[data-mirrel-widget-status]`, `''` untuk tamu; contoh
`const pagesWidgetsAction = widgetAddActionHtml('pagesWidgets', login);`, atau lewat
`context.widgetAddActionHtml('pagesWidgets')` yang sudah membaca `res.locals.login`). Theme controller cukup membangun
`dataReturn` berisi `post` asli
lalu memanggil `return asLogin(dataReturn);` (tanpa opsi variant):
- `login = true` -> `asLogin` mengembalikan salinan `dataReturn` dengan semua field editor
  diganti markup widget internal: `post.content` memakai widget Quill ber-toolbar lengkap
  (`id` **unik + acak** `quill-editor-<postId>-<field>-<random>`, partial internal
  `system/view/admin/partials/quill-editor.ejs`, isi awal kolom di-escape EJS), sedangkan
  `post.title` dan `post.h1`..`post.h6` memakai widget inline `contenteditable`
  (`id` unik + acak `contenteditable-<postId>-<field>-<random>`, partial internal
  `system/view/admin/partials/contenteditable.ejs`, pembungkus
  `[data-mirrel-contenteditable-widget]`, `[data-inline-status]`, `mirrel-data-json="{id, table,
  field}"`, tanpa Quill simple). View hanya mencetak `<%- post[field] %>`. Karena yang diubah
  adalah locals `post`, hasilnya sama di halaman HTML **dan** pada `?data=json`. Objek `post`
  asli tidak dimutasi.
- `login = false` -> `asLogin` mengembalikan `dataReturn` apa adanya; field `post` tetap nilai
  asli dan halaman hanya menampilkan konten tanpa widget/aset Quill. Field `title` dan
  `h1`..`h6` berisi HTML tersanitasi (`cleanHtml`) sehingga view merendernya dengan `<%- %>`;
  saat guest tidak ada atribut `contenteditable`/`mirrel-data-json`.
- Partial gagal dirender -> `asLogin` mengembalikan `dataReturn` asli + log warning (tidak
  melempar error).

Partial aman di-include berulang untuk banyak post/editor dalam satu halaman. Semua editor
Quill memakai `TOOLBAR_FULL` di `system/public/js/cms-editor.js`; placeholder dibaca dari
`data-quill-placeholder` (`Write content...`). Script ini menginisialisasi semua holder
`[data-mirrel-editor]` dan semua field inline `[data-mirrel-contenteditable]` (plus fallback
`[contenteditable="true"][mirrel-data-json]`).
Untuk Quill, tombol (`data-quill-action="save|reset"`) serta status (`data-quill-status`)
dicocokkan per pembungkus `[data-mirrel-editor-widget]`; id lama
`#quill-save`/`#quill-reset`/`#quill-status` tetap didukung untuk view satu editor. Tiap editor
membawa `mirrel-data-json="{id, table, field}"`, jadi tombol Simpan atau shortcut
`Ctrl+S` / `Cmd+S` untuk field yang sedang aktif (Quill maupun inline) menyimpan kolom `field`
masing-masing lewat REST API CMS global `PUT/GET /api/v1/cms/posts/:id` (body `{ field, content }`;
butuh login admin/editor lewat `/login` atau Bearer token); HTML hasil editor
(`getSemanticHTML()`) adalah format yang sama dengan kolom `post.content`. CSP dinonaktifkan di
`server.js`, jadi CDN eksternal tidak perlu allowlist.

Gambar yang di-paste ke editor Quill (screenshot, "Copy image", atau HTML berisi
`<img src="data:image/...">`/`blob:`) diunggah otomatis oleh `cms-editor.js` ke
`POST /api/v1/uploads/clipboard` memakai session `/login` (atau Bearer token admin/editor).
Editor mengirim `tableName=post`, `tableField=content`, dan `tableId=<post.id>` dari metadata
`mirrel-data-json`; server menyimpan file dengan nama UUID di `public/upload/clipboard/`,
mencatat satu baris di tabel `clipboard` (`tableName='post'`, `tableField='content'`,
`tableId=post.id`, `fileName='<uuid>.<ext>'` yaitu nama file gambar clipboard, `presence=1`,
`inputBy`/`updateBy`=user uploader), lalu URL relatif
`/upload/clipboard/<uuid>.<ext>` dimasukkan sebagai gambar Quill; URL relatif ini tetap
dipertahankan `cleanHtml()` saat post disimpan (berbeda dengan `data:` yang dibuang). Kontrak
lengkap ada di `public/upload/clipboard/README.md`.

| Catatan penting | Keterangan |
| --- | --- |
| `SESSION_SECRET` | Wajib diganti di production; tanpa itu dipakai nilai default di `server.js`. |
| Penyimpanan session | Masih **MemoryStore** (default express-session): hilang saat server restart dan tidak cocok untuk multi-proses. Untuk production pasang store seperti `express-mysql-session`/Redis. |
| Isi session | Hash password tidak pernah masuk session; hanya `id`, `name`, `email`, `role`, `loginAt`. |
| Redirect CMS | `GET /login`, `POST /logout`, dan `requireSessionUser` hanya mengalihkan ke origin `CMS_URL` (bukan dari parameter user), jadi tidak ada open redirect. |
| CORS credentials | Hanya origin di `CMS_URL` / `CORS_ORIGINS` yang mendapat `Access-Control-Allow-Origin` + `Access-Control-Allow-Credentials: true`; origin lain tetap `*` tanpa credentials. |
| Bridge session | `POST /api/v1/auth/session` wajib Bearer token valid (`authenticate`) dan me-regenerate session id; `DELETE /api/v1/auth/session` hanya menghapus session milik cookie pengirim. |
| Logout | Memakai `POST` agar tidak bisa dipicu lewat tautan/GET (mengurangi risiko logout CSRF). |
| Proteksi halaman | Tambahkan `requireSessionUser` pada route web yang butuh login. |

## REST API v1

Base URL: `/api/v1`

| Method | Endpoint | Akses | Keterangan |
| --- | --- | --- | --- |
| GET | `/health` | Publik | Status aplikasi & database |
| POST | `/auth/register` | Publik | Registrasi user (role `user`) |
| POST | `/auth/login` | Publik | Login, mengembalikan JWT |
| GET | `/auth/me` | Bearer token | Profil user login |
| POST | `/auth/logout` | Bearer token | Info logout (token dihapus di client) |
| POST | `/auth/session` | Bearer token | Bridge session website: simpan `req.session.user` + kirim cookie `mirrel9.sid` dari JWT CMS (dipanggil CMS dengan `withCredentials: true`); response `{ user, sessionId }` |
| DELETE | `/auth/session` | Cookie session | Hapus session website + cookie `mirrel9.sid` (dipanggil layar logout CMS; token tidak wajib) |
| GET | `/pages` | Publik / token | List halaman; `page`, `limit`, `search`, `status`, `presence`, `landingPage`, `pagesId` |
| GET | `/pages/:id` | Publik / token | Detail halaman |
| GET | `/pages/:id/posts` | Publik / token | Post milik satu halaman (`pages.id = post.pagesId`) |
| POST | `/pages` | admin / editor | Membuat halaman |
| PUT | `/pages/:id` | admin / editor | Memperbarui halaman (parsial) |
| DELETE | `/pages/:id` | admin / editor | Menghapus halaman (soft delete: `presence = 0`, `slug` menjadi `delete-<id>-<YYYYMMDDHHmmss>`) |
| GET | `/posts` | Publik / token | List post; `page`, `limit`, `search`, `status`, `pagesId`, `usersGroupId`, `category` |
| GET | `/posts/:id` | Publik / token | Detail post |
| POST | `/posts` | admin / editor | Membuat post |
| PUT | `/posts/:id` | admin / editor | Memperbarui post (parsial) |
| DELETE | `/posts/:id` | admin / editor | Menghapus post |
| POST | `/widgets` | admin / editor | Membuat widget baru; body `{ category, pagesId?, title?, h1?..h6?, img?, href?, content?, publishedDate?, sorting?, status? }` (default `title` = `category`, `h1` = `title`, `sorting` 999, `status` 1, `pagesId` kosong = widget global) |
| PUT | `/widgets/sorting` | admin / editor | Simpan urutan widget hasil drag & drop; body `{ category, items: [{ id, sorting }] }`; update `widget.sorting` (plus `updateBy`/`updateDate`) hanya untuk `WHERE category = ? AND id IN (...)` |
| DELETE | `/widgets/:id` | admin / editor | Menghapus widget (hard delete); dipakai tombol Delete (`.mirrel9-delete-handle`) di widget grid `themes/view/pages.ejs` yang hanya tampil saat login; `404` bila widget tidak ditemukan |
| GET | `/cms` | admin / editor | Info tabel CMS yang didukung editor (`post/posts`, `widget/widgets`, `label/labels`) beserta kolom editornya (`fields`) |
| GET | `/cms/:table/:id` | admin / editor | Ambil satu record CMS untuk editor HTML |
| PUT | `/cms/:table/:id` | admin / editor | Update satu kolom editor (HTML dibersihkan `cleanHtml()`); body `{ "content": "...", "field"?: "content"\|"title"\|"h1".."h6" }` (`field` default `content`) |
| POST | `/uploads/clipboard` | admin / editor | Upload gambar clipboard untuk editor Quill (`multipart/form-data`: file `image` maks 5 MB, PNG/JPEG/GIF/WebP diverifikasi dari magic bytes, plus `tableName=post`, `tableField=content`, `tableId=<post.id>`); menyimpan file di `public/upload/clipboard/`, menambah baris tabel `clipboard` (`fileName` = nama file `<uuid>.<ext>`), respons `201` berisi `{ id, url: '/upload/clipboard/<uuid>.<ext>', filename, mime, size }` |

Catatan: endpoint `/articles` sudah **dihapus**; seluruh konten dikelola lewat `/posts`.

Catatan halaman (`pages`): pengunjung hanya melihat halaman dengan `status=1` dan `presence=1`.
User dengan token melihat semua dan boleh memakai `?status=0|1|all`, `?presence=0|1|all`,
`?landingPage=0|1|all`, `?pagesId=<id induk>`. Kolom `slug` (unik) adalah URL publik halaman:
dibuat otomatis dari `name` (`Tentang Kami` -> `tentang-kami`, duplikat menjadi
`tentang-kami-2`) dan hanya boleh satu segmen karena dipakai sebagai `/<slug>`. Kolom `url` tetap
dipertahankan untuk kompatibilitas URL lama `/p/<url>` dan boleh berisi segmen
(`produk/unggulan`). Halaman dengan `ilock=1` tidak bisa diubah/dihapus (HTTP `423`) kecuali
mengirim `{"ilock": 0}` untuk membuka kunci. `DELETE` mengembalikan `409` selama halaman masih
memiliki sub-halaman **atau** masih memiliki post (`post.pagesId`), jadi pindahkan/hapus post
terlebih dahulu. `DELETE` hanya **soft delete**: baris tidak dibuang dari database, `presence`
diubah menjadi `0` (halaman hilang dari situs publik, navigasi, daftar publik, dan `GET /pages/:id`
untuk tamu) dan `slug` diganti menjadi `delete-<id>-<YYYYMMDDHHmmss>` (waktu lokal server) supaya
slug aslinya bebas dipakai halaman baru. Karena `GET /pages` dengan token masih mengembalikan baris
ber-`presence=0` secara default, daftar CMS di Angular selalu mengirim `?presence=1`.

Catatan post (`post`): pengunjung hanya melihat post dengan `status=1`. User dengan token melihat
semua dan boleh memakai `?status=0|1|all`, `?pagesId=<id halaman>`, `?usersGroupId=<id grup>`,
`?category=<kategori>`, serta `?search=` (mencari `title` dan `slug`). Kolom `slug` dibuat otomatis
dari `title` (`Judul Post` -> `judul-post`, duplikat menjadi `judul-post-2`) dan wajib unik. Urutan
daftar: `sorting` ASC lalu `publishedDate` terbaru. Kolom `h1`-`h6`, `img`, dan `content` disimpan
sebagai teks/HTML (HTML dibersihkan dengan `sanitize-html`), sedangkan `publishedDate` menerima
ISO 8601 (`2026-01-31T10:00:00Z`) atau format MySQL (`2026-01-31 10:00:00`). `pagesId` yang tidak
ada ditolak dengan `422`; `pagesId = 0` berarti post belum menempel ke halaman mana pun.

Endpoint `/pages/:id/posts` memaksa filter `pagesId` dari parameter sehingga isinya selalu post
milik halaman tersebut. Pengunjung juga menerima `404` bila halamannya tidak aktif/tidak tampil.

Catatan widget (`/widgets`): `POST /api/v1/widgets` dipakai tombol **Add Widget** di
`themes/view/pages.ejs` (lewat `cms-editor.js`, body `{ "category": "pagesWidgets" }`, lalu reload).
Hanya `category` yang wajib; `title` default ke `category`, `h1` default ke `title`, `h2`..`h6`,
`img`, `href`, `content` default kosong, `sorting` default 999, `status` default 1, dan
`publishedDate` default waktu sekarang (menerima ISO 8601 atau format MySQL). `pagesId` kosong/0
berarti widget global (`NULL` di database, sama seperti card bawaan `pagesWidgets`); `pagesId` yang
tidak ada ditolak `422`. Kolom `content` dibersihkan `cleanHtml()`, kolom teks dengan `cleanText()`.
`inputBy`/`updateBy` diisi user yang login. Akses `admin`/`editor` lewat session cookie `/login`
atau Bearer token: tanpa login `401`, role lain `403`, data tidak valid `422`.

`PUT /api/v1/widgets/sorting` dipakai drag & drop grid `themes/view/pages.ejs`: setelah
`dragItemPositioned`, `cms-editor.js` mengirim `{ category, items: [{ id, sorting }] }` (kategori
dari atribut `data-mirrel-widget-category` grid, default `pagesWidgets`) lalu model menjalankan
`UPDATE widget SET sorting = CASE id ... WHERE category = ? AND id IN (...)` sehingga hanya baris
kategori tersebut yang diubah. `category` wajib, `items` minimal 1, setiap `id` >= 1 dan `sorting`
0-32767; `id` duplikat ditolak `422`.

`DELETE /api/v1/widgets/:id` dipakai badge **Delete** (`.mirrel9-delete-handle`) di tiap card widget
`themes/view/pages.ejs`; badge (bersama `.mirrel9-drag-handle` dan tombol Edit) berasal dari
properti `action` di tiap item widget yang ditempelkan system helper `widgetActionRows` /
`widgetActionHtml` (`system/helper/editor.js`, otomatis lewat `context.getWidget(...)`; berisi
handle saat `login`, `''` untuk guest) dan dicetak view dengan `<%- i.action %>`; `cms-editor.js`
(login-only lewat `cms-footer.ejs`, jadi halaman tamu tidak memuatnya; bagian delete juga hanya
aktif saat badge login ada) meminta konfirmasi `window.confirm` lalu mengirim `DELETE`
dengan id dari `.grid-item` (`data-mirrel-widget-id` atau `data-id`), menampilkan status di
`[data-mirrel-widget-status]`, dan reload halaman setelah berhasil. Baris benar-benar dihapus
(`DELETE FROM widget WHERE id = ?`); id yang tidak ada dibalas `404`.

Catatan CMS editor (`/cms`): endpoint global untuk editor HTML di halaman web. Tabel yang didukung:
`post` (alias `posts`), `widget` (`widgets`), dan `label` (`labels`). `PUT /cms/:table/:id` mengubah
satu kolom editor sesuai body `field` (default `content`; string kosong diperbolehkan, HTML
dibersihkan `cleanHtml()`): tabel `post` dan `widget` menerima `content`, `title`, `h1`..`h6`;
tabel `label` hanya `content`. Field yang tidak didukung untuk tabel tersebut ditolak `422`.
Tabel `post`/`widget` ikut memperbarui `updateBy`/`updateDate`. Akses `admin`/`editor`: selain
`Authorization: Bearer <token>`, endpoint ini menerima **session cookie** `mirrel9.sid` (dibuat CMS
lewat `POST /api/v1/auth/session`, middleware `authenticateSessionOrToken`), sehingga tombol **Simpan** pada editor Quill di
`themes/view/posts.ejs` bisa menyimpan tanpa menaruh JWT di browser. Tabel/ID/field yang tidak
valid menghasilkan `422`/`404`; tanpa login `401`; role lain `403`.

Catatan upload clipboard (`/uploads`): endpoint `POST /api/v1/uploads/clipboard` khusus gambar yang
di-paste ke editor Quill. Body `multipart/form-data` dengan satu file di field `image` (ukuran
maksimal 5 MB; tipe PNG, JPEG, GIF, atau WebP dan isi file diverifikasi lewat magic byte, bukan dari
nama file/header klien) ditambah field teks `tableName` (wajib `post`/`posts` dinormalisasi
menjadi `post`, atau `widget`/`widgets` dinormalisasi menjadi `widget`), `tableField` (opsional,
default dan satu-satunya nilai yang diterima: `content`), dan `tableId` (wajib, `post.id` atau
`widget.id` yang ada). File disimpan di
`public/upload/clipboard/<uuid>.<ext>` lalu disajikan sebagai `/upload/clipboard/<uuid>.<ext>`, dan
setiap upload berhasil menambah satu baris tabel `clipboard`: `tableName='post'` atau `'widget'`,
`tableField='content'`, `tableId` = id record, `fileName='<uuid>.<ext>'` (nama file hasil upload
clipboard, sama dengan `filename` di respons), `presence=1` (default), `inputBy`/`updateBy` = id
user yang login, `publishedDate`/`inputDate`/`updateDate` = `CURRENT_TIMESTAMP` (default). Bila INSERT
gagal, file yang sudah ditulis dihapus lagi. Respons `201` berisi
`{ id, url, filename, mime, size }` (`id` = id baris `clipboard`). Akses `admin`/`editor` lewat
session cookie `/login` atau Bearer token: tanpa login `401`, role lain `403`; field/MIME salah
atau isi bukan gambar `400`; file lebih dari 5 MB `413`; `tableName`/`tableField`/`tableId` kosong
atau salah, atau post tidak ditemukan `422`. DDL tabel `clipboard` ada di
`system/database/schema.sql` (dijalankan ulang dengan aman lewat `npm run db:setup` karena memakai
`CREATE TABLE IF NOT EXISTS`). File runtime di folder tersebut di-ignore `.gitignore` (folder dan
`README.md` tetap di-commit). Detail kontrak: `public/upload/clipboard/README.md`.

### Format response

```json
{
  "success": true,
  "message": "Daftar post",
  "data": [],
  "meta": { "page": 1, "limit": 10, "total": 0, "totalPages": 0, "hasPrevPage": false, "hasNextPage": false }
}
```

Error validasi mengembalikan `422` dengan array `errors` berisi `{ field, location, message }`.

### Contoh pemakaian

```bash
# Login
curl -X POST http://localhost:3000/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"admin@mirrel9.local\",\"password\":\"Admin#12345\"}"

# Buat halaman (ganti <TOKEN>)
curl -X POST http://localhost:3000/api/v1/pages \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <TOKEN>" \
  -d "{\"name\":\"Tentang Kami\",\"metadataDescription\":\"Profil perusahaan\",\"sorting\":1}"

# Daftar semua halaman (termasuk yang nonaktif) + filter sub-halaman
curl "http://localhost:3000/api/v1/pages?status=all&pagesId=1" \
  -H "Authorization: Bearer <TOKEN>"

# Buat post yang menempel ke halaman id 1 (ganti <TOKEN>)
curl -X POST http://localhost:3000/api/v1/posts \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <TOKEN>" \
  -d "{\"title\":\"Rilis Versi 9\",\"category\":\"berita\",\"pagesId\":1,\"content\":\"<p>Isi post</p>\",\"status\":1}"

# Daftar post + filter kategori & pencarian
curl "http://localhost:3000/api/v1/posts?page=1&limit=5&category=berita&search=rilis"

# Post milik satu halaman (relasi pages.id = post.pagesId)
curl "http://localhost:3000/api/v1/pages/1/posts?limit=20"

# Upload gambar clipboard untuk editor Quill (ganti <TOKEN> dan <POST_ID>)
curl -X POST http://localhost:3000/api/v1/uploads/clipboard \
  -H "Authorization: Bearer <TOKEN>" \
  -F "image=@C:\path\ke\gambar.png;type=image/png" \
  -F "tableName=post" -F "tableField=content" -F "tableId=<POST_ID>"
```

## Menambah fitur baru

1. Tambah tabel di `system/database/schema.sql` (dan seed di `system/database/setup.js` bila perlu).
2. Buat model di `system/model/` yang memakai `db.query()`.
3. Buat controller API di `system/controller/api/`; untuk halaman web, controller bawaan system
   hanya `web.controller.js` dan `auth.controller.js` (variable custom halaman ditaruh di
   `themes/controller/<nama view>.controller.js`, bukan controller baru di dalam `system/`).
4. Daftarkan route baru di `system/router/api/` atau `system/router/web/`.
5. Buat view EJS di `themes/view/` dan gunakan partials yang sudah ada.
6. Bila view butuh variable custom/query tambahan, tambahkan di
   `themes/controller/<nama view>.controller.js` (lihat bagian Theme controller).

Endpoint yang punya relasi ke halaman sebaiknya meniru `/pages/:id/posts`: validasi dulu halaman
induknya, lalu paksa filter `pagesId` dari parameter (bukan dari query string).

## Keamanan yang sudah diterapkan

- `helmet` untuk header keamanan standar; CSP sengaja dinonaktifkan (`contentSecurityPolicy: false`)
  agar view bebas memuat aset dari CDN eksternal (Bootstrap, Quill, font, gambar, iframe).
  Bila CSP ingin diaktifkan lagi, atur allowlist-nya di `server.js`.
- Pembingkaian iframe: `frameguard` helmet dimatikan (`frameguard: false`) dan penggantinya
  diatur lewat `FRAME_ANCESTORS` di `.env` (`Content-Security-Policy: frame-ancestors ...`):
  - `*` atau kosong (default) -> header CSP `frame-ancestors` **tidak** dikirim, sehingga
    website boleh ditampilkan di `<iframe>` halaman luar mana pun, termasuk halaman lokal
    `file://` (mis. `iframe.html` yang dibuka langsung dari file manager) maupun layar Home
    CMS Angular (`http://localhost:4200`).
  - daftar origin dipisah spasi (mis. `FRAME_ANCESTORS="'self' http://localhost:4200
    https://cms.example.com"`) -> hanya origin itu yang boleh membingkai (disarankan untuk
    production bila website hanya dipakai di dalam CMS).
  - `none` -> `frame-ancestors 'none'` (tidak boleh dibingkai sama sekali).
  Mode yang aktif dicetak saat start: `[APP] Iframe framing: ...`.
  Catatan: untuk login di dalam iframe dari origin lintas-site (bukan `localhost`/CMS), set
  `SESSION_COOKIE_SAMESITE=none` di `.env` (default `lax`) dan akses website lewat HTTPS (langsung
  atau via reverse proxy + `TRUST_PROXY`); di HTTP biasa cookie otomatis jatuh ke `SameSite=Lax`
  sehingga iframe lintas-site tampil sebagai tamu.
  Jembatan URL preview: `/system/js/cms-editor.js` (sumber `system/public/js/cms-editor.js`;
  bagian pertama script itu adalah jembatan preview) dicetak oleh
  `system/view/admin/partials/cms-footer.ejs` (global `cmsFooter`, login-only) di setiap halaman
  yang login. Saat website dibingkai `<iframe>` (layar Home CMS Angular), script mengirim
  `{ type: 'mirrel9:preview-url', url: location.href }` ke parent lewat `postMessage` setelah halaman
  siap, tiap `history.pushState`/`replaceState`/`popstate`/`hashchange`,
  dan saat CMS meminta lewat `{ type: 'mirrel9:preview-url-request' }`; parent wajib memvalidasi
  `event.origin` + `event.source` sebelum memakai nilainya. Script yang sama juga mengirim
  `{ type: 'mirrel9:open-widget-request', id }` saat tombol **Edit** kartu widget di
  `themes/view/pages.ejs` diklik (selector `[data-mirrel-action="edit-widget"]`, id dari
  `data-mirrel-widget-id` / `data-id` kartu `.grid-item` / `data-mirrel-widget-data`), supaya CMS
  membuka modal edit widget (`openWidgetModal(id)` di layar Home). Tombol Edit itu bukan markup
  statis di view: ia bagian dari `widgets[].action` yang ditempelkan system helper
  `widgetActionHtml(id)` (`system/helper/editor.js`, otomatis lewat `context.getWidget(...)`),
  jadi hanya ada saat login —
  tamu tidak pernah menerimanya (mengedit widget butuh session login). Tidak ada data rahasia yang
  dikirim, dan di luar iframe (dibuka langsung) script tidak melakukan apa pun.
  Script ini login-only (revisi `cms-footer.ejs`): tag `<script>`-nya ada di `cms-footer` (global
  `cmsFooter`; `''` untuk tamu), jadi halaman tamu tidak memuatnya dan laporan URL berjalan saat
  session website login — di dalam `<iframe>` CMS Angular session itu di-set oleh
  `POST /api/v1/auth/session`. `/system/js/cms-editor.js` WAJIB tetap di folder system
  (`system/public/js/`); `server.js` masih mencantumkannya di `PUBLIC_SYSTEM_ASSETS` bersama
  `/styles/drag-and-drop.css`, jadi URL-nya masih bisa di-fetch langsung — tag login-only di
  `cms-footer.ejs` yang membatasi pemuatan. Script menjaga dirinya dari pemuatan ganda
  (`window.__mirrel9CmsEditorLoaded`), jadi template yang memasang tag `<script>` sendiri tetap aman.
- `cors` dengan credentials terbatas: hanya origin `CMS_URL`/`CORS_ORIGINS` yang boleh mengirim
  cookie session website (`Access-Control-Allow-Credentials: true`), origin lain tetap `*` tanpa
  credentials; limit ukuran body JSON/urlencoded (`1mb`).
- Password di-hash dengan `bcryptjs` (10 salt rounds).
- Autentikasi JWT untuk REST API + pembatasan role (`admin`, `editor`).
- Login website memakai session (`express-session`): cookie `httpOnly`, `sameSite` dari
  `SESSION_COOKIE_SAMESITE` (`lax` default, `none` untuk iframe lintas-site), `secure` di
  production atau saat `sameSite=none`, session id di-regenerate oleh `storeSessionUser()` saat CMS
  memanggil `POST /api/v1/auth/session`, dan redirect login/logout hanya ke origin `CMS_URL`
  (tidak memakai parameter redirect dari user).
- Validasi input memakai `express-validator`.
- Upload clipboard: hanya role `admin`/`editor`, field `image`, ukuran maksimal 5 MB, tipe gambar
  diverifikasi dari magic byte, nama file UUID (nama asli dari klien diabaikan), file disimpan
  di memori sampai lolos validasi, dan `tableName`/`tableField`/`tableId` divalidasi (hanya
  `post`/`content` dengan `post.id` yang benar-benar ada) sebelum file atau baris `clipboard`
  ditulis.
- Konten post disanitasi dengan `sanitize-html` sebelum disimpan.
- Query SQL selalu memakai parameter binding (anti SQL injection).
- Error internal tidak membocorkan stack trace saat `NODE_ENV=production`.
