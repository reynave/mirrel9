server/
├── AI-AGENT/                # agent handbooks (agent-server.md, agent-cms.md, folder.md, vendor.md) - free to read/edit
├── public/                  # all public assets: css, images, uploads
│   └── upload/clipboard/    # runtime images pasted into the Quill editor (served at /upload/clipboard; keep README.md)
├── system/                  # DO NOT EDIT - core application code
│   ├── controller/          # api/ (JSON) and web/ (EJS pages)
│   ├── database/            # schema.sql + setup.js (npm run db:setup)
│   ├── helper/              # response, jwt, password, slug, theme, label, post, widget, etc.
│   ├── middleware/          # auth, session, navigation, validate, upload (multer), error
│   ├── model/               # SQL queries (db, user, page, post, label, widget, cms, clipboard)
│   ├── public/              # system assets served at /system only when logged in
│   │   ├── js/cms-editor.js        # Editor widgets + widget drag & drop grid + widget delete badge
│   │   ├── styles/quill-editor-custom.css  # Editor widget styles
│   │   ├── styles/drag-and-drop.css        # Widget grid drag & drop + delete badge styles
│   │   └── README.md
│   ├── router/              # api/ and web/
│   ├── validation/          # express-validator rule sets
│   └── view/                # internal system templates (DO NOT EDIT)
│       └── admin/partials/  # internal partials (DO NOT EDIT; see its README.md)
│           ├── quill-editor.ejs        # Quill widget, full toolbar (rendered by asLogin for post.content)
│           ├── contenteditable.ejs     # Inline contenteditable widget (rendered by asLogin for title + h1..h6)
│           ├── cms-footer.ejs        # Login-only: cms-editor.js (defer) + drag-and-drop.css + /env.js + Quill/Packery/Draggabilly CDN (server.js -> res.locals.cmsFooter, '' for guests)
│           └── README.md         # Explanation of this internal partials folder
├── install/                 # /install wizard - DELETE THIS FOLDER WHEN DONE
├── themes/
│   ├── controller/          # theme controllers (editable) - custom variables per view
│   │   ├── README.md              # controller contract, context API, asLogin source
│   │   ├── home.controller.js     # for themes/view/home.ejs
│   │   ├── pages.controller.js    # for themes/view/pages.ejs
│   │   └── posts.controller.js    # for themes/view/posts.ejs
│   └── view/                # website markup ONLY (editable)
│       ├── README.md        # theme view concept: files, locals inheritance, asLogin (?data=json)
│       ├── home.ejs         # landing page theme (pages.themes = home)
│       ├── pages.ejs        # default template for /<slug> pages
│       ├── posts.ejs        # post list + detail
│       ├── partials/        # head, navbar, footer
│       └── error/           # 404.ejs, 500.ejs
├── .env                     # local configuration (never commit)
└── server.js                # Express bootstrap - not meant to be edited by users

EDIT RULES
- Users only need to touch: themes/controller/**, themes/view/**, public/**, .env
- Do not edit: system/**, server.js (including system/view/admin/partials/**)
- `public/upload/clipboard/` holds runtime images uploaded by the Quill editor clipboard paste
  (`POST /api/v1/uploads/clipboard`). Keep the folder and its `README.md` (runtime files are
  ignored by `.gitignore`); see `public/upload/clipboard/README.md`.
- The `clipboard` table logs every editor paste upload: `tableName = 'post'`,
  `tableField = 'content'`, `tableId = post.id`, `fileName = '<uuid>.<ext>'` (stored clipboard
  image name), `presence = 1`, `inputBy`/`updateBy` = uploader user id (DDL in
  `system/database/schema.sql`, model `system/model/clipboard.model.js`).
- All code, comments, documentation, and UI copy must be written in English (JSDoc, inline
  comments, EJS <%# ... %> comments, developer-facing logs/messages, API/validation messages, EJS
  page copy). English is the primary language of this project: never add new Indonesian text.
  Legacy Indonesian strings that still exist in runtime copy (API messages, `/install` views,
  demo seed data) are translated to English when the file is touched. Update comments in any
  file you modify.
- Theme views print the internal CMS footer with the global view variable `cmsFooter`
  (`<%- cmsFooter %>` before `</body>`): it comes from `res.locals.cmsFooter` in `server.js`
  (the `system/view/admin/partials/cms-footer.ejs` markup when `login` is true, `''` for guests),
  so any view can use it without an `if (login)` wrapper (`themes/view/posts.ejs`,
  `themes/view/pages.ejs`, `themes/view/home.ejs`). The partial holds every editor tag
  (`cms-editor.js` `defer`, `drag-and-drop.css`, `/env.js`, Quill/Packery/Draggabilly CDN) and
  is login-only; `/system/js/cms-editor.js` MUST stays in `system/public/js/` and is never
  loaded from `themes/view/partials/head.ejs`.
  Editor widgets are rendered automatically by `asLogin(dataReturn)` for `post` rows and
  `asLoginWidgets(widgets, { login })` for `context.widgets(...)` rows: `content` uses the
  full-toolbar Quill widget (`quill-editor.ejs`), while `title` + `h1`..`h6` use
  the inline contenteditable widget (`contenteditable.ejs`, saved with Ctrl+S, no Quill simple
  toolbar). Themes never include or edit those partials and never write `contenteditable` /
  `mirrel-data-json` markup themselves; views only print `<%- record[field] %>`.
  `context.widgets(...)` / `context.getWidget(...)` also stamp every widget row with `action`
  (global `widgetActionHtml(id)` / `widgetActionRows(widgets, login)` in
  `system/helper/editor.js`): login-only drag handle + Delete badge + Edit button, `''` for
  guests, printed by the view as `<%- item.action %>` with no login branch. The login-only
  Add Widget bar comes from the global `widgetAddActionHtml(category, login)` in the same
  helper (`''` for guests, printed as `<%- pagesWidgetsAction %>`).
- install/ is only used during installation; once finished this folder may be deleted.
- New page theme: add themes/view/<name>.ejs then fill the
  pages.themes column with that <name> (letters/digits, -, _).
  Optional: create themes/controller/<name>.controller.js with the same pattern
  as the built-in controllers to add custom variables for that theme.

THEME CONTROLLER (themes/controller/<view>.controller.js)
- The system always prepares the built-in variables (from system/database), then calls
  the theme controller matching the view name before EJS is rendered:
  home -> home.controller.js, pages -> pages.controller.js,
  posts -> posts.controller.js, custom theme -> <name>.controller.js.
- The controller file exports an async function (locals, context) and returns an
  object of variables for the view. The result is merged into the built-in locals (it may
  override built-in values). Without a controller file, the system still works with the built-in locals.
- locals  : built-in system variables already used by the views:
            home  -> title, databaseError, navigation, posts
                     (landing page also: page, theme, breadcrumb, children, pagination)
            pages -> title, page, theme, databaseError, navigation, posts,
                     breadcrumb, children, pagination
            posts -> title, post, posts, page, related, search, category,
                     pagination, navigation
- context : { req, res, params, query, db, label, post, widgets, models, helpers }
            - db.query(sql, params) -> array of rows (uses `?` parameter binding)
            - label(name, fallback = '') -> label content from the `label` table;
              when missing it auto-inserts content = fallback (or name when
              fallback is empty), empty content is filled with the default, DB down -> default
              (row(name) -> { id, name, content, href }, all() -> { name: content })
            - post(key, options) -> one post object from the `post` table; the key
              is the URL slug (`slugify(key)`); when missing it auto-inserts
              a default post with that slug; a number = id; by-category mode
              is read-only; default status = 1; post.all(options) -> array of posts
            - widgets(category, options) -> array of active widgets (`status = 1`)
              from the `widget` table WHERE category = ? (empty category = all);
              when a non-empty category has no data, it auto-inserts one default
              widget and returns the array containing that row;
              options { status, pagesId }; DB down -> empty array
            - asLogin(dataReturn) -> global function: when dataReturn.login is true,
              post.content is replaced with the full-toolbar Quill widget and
              post.title + post.h1..h6 with the inline contenteditable widget.
              Otherwise dataReturn is returned as-is (original post values); views
              only print the fields (post.content / post[field])
            - models.label / page / post / user / widget -> ready-made queries
            - helpers.format / sanitize / slug / pagination / navigation / label / post / widgets / editor
- Global variables from res.locals (currentPath, year, appName, formatDate,
  truncate, plainText, pageHref, postHref, apiUrl, cmsUrl, sessionUser, login,
  cmsFooter) remain automatically available in EJS without being returned by the
  controller. `login` is a boolean: true when the website login session is active,
  false for guests. `cmsFooter` is the Quill/editor asset markup of
  `system/view/admin/partials/cms-footer.ejs` when logged in and '' for guests.
- EJS views MUST NOT query the database; put queries in the theme controller and
  return the result as a variable for the view.
- Example of a manual query in a theme controller:
  const rows = await context.db.query(
    'SELECT COUNT(*) AS total FROM `post` WHERE `status` = 1',
  );
  return { totalPosts: Number(rows[0] ? rows[0].total : 0) };
- Example of reading a label from the `label` table (column `name` -> `content`); if
  `site_name` does not exist yet, it is auto-inserted with content 'MIRREL 9':
  const siteName = await context.label('site_name', 'MIRREL 9');
  return { siteName };
- Example of reading one post and widgets by category (auto-inserts a
  post with a URL slug / default widget when missing):
  const post = await context.post('sample_post'); // object; slug `sample-post`
  const widgets = await context.widgets('categories'); // array of widgets
  return { post, widgets };
