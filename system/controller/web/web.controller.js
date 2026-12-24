const asyncHandler = require('../../helper/asyncHandler');
const HttpError = require('../../helper/httpError');
const pageModel = require('../../model/page.model');
const postModel = require('../../model/post.model');
const { cleanText } = require('../../helper/sanitize');
const { getPagination, buildMeta } = require('../../helper/pagination');
const { findBreadcrumb, buildNavigation, pageHref } = require('../../helper/navigation');
const {
  resolvePageView,
  applyThemeController,
  buildThemeContext,
} = require('../../helper/theme');
const { wantsJsonData } = require('../../helper/request');
const { getNavigationRows } = require('../../middleware/navigation.middleware');

/**
 * Built-in web (SSR) controller for every public route of the website:
 * `/`, `/<pageSlug>`, `/<pageSlug>/<postSlug>`, `/post`, `/post/:slug` and the
 * legacy `/p/<url>` redirect. `/login`, `/logout` and `/akun` stay in
 * `auth.controller.js`.
 *
 * Every handler builds one locals object, runs the matching theme controller
 * (`themes/controller/<view>.controller.js`) via `applyThemeController`, then
 * renders the EJS view - or returns the same locals as JSON when the request
 * carries `?data=json` (`sendView`).
 *
 * Two locals shapes:
 * - page views (`renderPage`, `/` and `/<pageSlug>`): title, page, theme,
 *   databaseError, navigation, posts, breadcrumb, children, pagination;
 * - post views (`postViewLocals`, `/post`, `/post/:slug`,
 *   `/<pageSlug>/<postSlug>`): title, navigation, post, posts, page, related,
 *   search, category, pagination, login.
 * The `/` fallback (no landing page / database down) sends only title,
 * databaseError, navigation and posts to `themes/view/home.ejs`.
 */

const MAX_LIMIT = 24;

/**
 * Menu tree for view locals. The `pages` rows are already loaded by the
 * `loadNavigation` middleware for this request (`res.locals.navigationRows`),
 * so there is no extra query.
 *
 * @param {import('express').Response} res
 * @returns {Array<object>}
 */
function navigationLocal(res) {
  return buildNavigation(getNavigationRows(res) || []);
}

/**
 * Public page from the first URL segment: `slug` first (new `/<slug>` URL),
 * then the legacy `url` column (`/p/<url>`). A page is publicly reachable when
 * `status` is not 0 (Visible or Unlisted) and `presence = 1`; otherwise 404.
 * Unlisted pages are reachable by direct URL but excluded from list/navigation.
 *
 * @param {string} identifier - URL segment (leading/trailing slashes optional)
 * @returns {Promise<object>}
 */
async function findPublicPage(identifier) {
  const key = String(identifier || '').trim().replace(/^\/+|\/+$/g, '');
  const page = key
    ? (await pageModel.findBySlug(key)) || (await pageModel.findByUrl(key))
    : null;

  if (!page || page.status === 0 || page.presence !== 1) {
    throw new HttpError(404, 'Halaman tidak ditemukan');
  }

  return page;
}

/**
 * Render the view, or return the same locals as JSON in data mode
 * (`?data=json`, see `system/helper/request.js`).
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {string} view - view name without `.ejs`
 * @param {object} locals - final locals (after the theme controller merge)
 * @returns {object} Express response
 */
function sendView(req, res, view, locals) {
  if (wantsJsonData(req)) {
    return res.json(locals);
  }

  return res.render(view, locals);
}

/**
 * Other posts of the same page (max 3), for the "related posts" block.
 *
 * @param {number|null} pagesId
 * @param {number} excludeId
 * @returns {Promise<Array<object>>}
 */
async function findRelated(pagesId, excludeId) {
  if (!pagesId) return [];

  const { rows } = await postModel.findAll({
    limit: 4,
    offset: 0,
    status: 1,
    pagesId,
  });

  return rows.filter((item) => item.id !== excludeId).slice(0, 3);
}

/**
 * Locals for `themes/view/posts.ejs`; the result goes through the theme
 * controller `themes/controller/posts.controller.js` (when present) so custom
 * variables can be added without touching `system/`.
 *
 * One shape is used by both list mode (`/post`) and detail mode
 * (`/post/:slug`, `/<pageSlug>/<postSlug>`): keys that do not apply are still
 * sent as `null`/`[]`/`''`, so the view reads every key directly (no `typeof`
 * guards) from a single source.
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {{ title: string, post?: object|null, posts?: Array<object>,
 *   page?: object|null, related?: Array<object>, search?: string,
 *   category?: string, pagination?: object|null }} data
 * @returns {Promise<object>}
 */
async function postViewLocals(req, res, data) {
  const locals = {
    title: data.title,
    navigation: navigationLocal(res),
    post: data.post || null,
    posts: data.posts || [],
    page: data.page || null,
    related: data.related || [],
    search: data.search || '',
    category: data.category || '',
    pagination: data.pagination || null,
    // Login state copied into locals so theme controllers can destructure it
    // directly (`const { login } = locals || {}`) like any other local.
    login: Boolean(res && res.locals && res.locals.login),
  };

  return applyThemeController('posts', locals, buildThemeContext(req, res));
}

/**
 * Render a page row with the template picked from `pages.themes`:
 * - `home` -> `view/home.ejs`, `foo` -> `view/foo.ejs`;
 * - empty / theme without a file -> `view/pages.ejs` (default page template).
 * Resolution lives in `helper/theme.js` (`resolvePageView`).
 *
 * All database data is collected in one `locals` object used by the view (and
 * returned as-is for `?data=json`): `page`, `posts`, `navigation`,
 * `breadcrumb`, `children`, `pagination`.
 *
 * Before render/JSON, `applyThemeController(view, ...)` runs
 * `themes/controller/<view>.controller.js` (when present) so users can add
 * custom variables/manual queries without changing `system/`.
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {object} page
 * @returns {Promise<void>}
 */
async function renderPage(req, res, page) {
  const { page: currentPage, limit, offset } = getPagination(req.query, {
    defaultLimit: 10,
    maxLimit: MAX_LIMIT,
  });

  const { rows, total } = await postModel.findAll({
    limit,
    offset,
    status: 1,
    pagesId: page.id,
  });

  // Navigation rows are already loaded by the `loadNavigation` middleware for
  // this request (`res.locals.navigationRows`), so there is no second query.
  const navigationRows = getNavigationRows(res) || await pageModel.findNavigation();
  const view = resolvePageView(page.themes, req.app.get('views'));
  console.log(`[WEB] Render page ${page.name} (${page.slug}) with theme "${view}"`, page);

  const locals = {
    title: page.name,
    page,
    theme: view,
    databaseError: null,
    navigation: buildNavigation(navigationRows),
    posts: rows,
    breadcrumb: findBreadcrumb(navigationRows, page),
    children: navigationRows.filter((item) => item.pagesId === page.id),
    pagination: buildMeta({ page: currentPage, limit, total }),
  };

  // The theme controller of this view (optional) may add or override locals,
  // e.g. custom variables from manual DB queries.
  const viewLocals = await applyThemeController(view, locals, buildThemeContext(req, res));

  return sendView(req, res, view, viewLocals);
}

/**
 * GET /
 * Main website URL follows `pages.landingPage = 1` (active & visible), then
 * renders through `renderPage` so the template follows the `pages.themes`
 * column (`home` -> `view/home.ejs`, empty -> `view/pages.ejs`).
 * When there is no landing page yet (or the database is not ready) it renders
 * `themes/view/home.ejs` with the 3 newest posts so the website still opens.
 *
 * System only has this built-in web controller; custom variables for the
 * `home`/`pages` views still live in `themes/controller/<view>.controller.js`
 * (`applyThemeController` in `renderPage` and in this fallback).
 */
const landing = asyncHandler(async (req, res) => {
  let databaseError = null;

  try {
    const landingPage = await pageModel.findLandingPage();

    if (landingPage) {
      return renderPage(req, res, landingPage);
    }
  } catch (error) {
    databaseError = 'Data halaman belum dapat dimuat. Pastikan MySQL berjalan, lalu jalankan "npm run db:setup".';
    console.error('[WEB] Gagal memuat landing page (pages.landingPage = 1):', error.code || error.message);
  }

  let posts = [];

  if (!databaseError) {
    try {
      const { rows } = await postModel.findAll({ limit: 3, offset: 0, status: 1 });
      posts = rows;
    } catch (error) {
      databaseError = 'Data post belum dapat dimuat. Pastikan MySQL berjalan, lalu jalankan "npm run db:setup".';
      console.error('[WEB] Gagal memuat post untuk halaman home:', error.code || error.message);
    }
  }

  const locals = {
    title: 'Selamat Datang',
    databaseError,
    navigation: navigationLocal(res),
    posts,
  };

  // Theme controller `themes/controller/home.controller.js` (optional).
  const viewLocals = await applyThemeController('home', locals, buildThemeContext(req, res));

  return sendView(req, res, 'home', viewLocals);
});

/**
 * GET /<pageSlug>
 * Navigator page: `pages.slug` matches the first URL segment (`/berita`,
 * `/tentang-kami`). A `landingPage = 1` page is rendered by `/`.
 */
const pageDetail = asyncHandler(async (req, res) => {
  const page = await findPublicPage(req.params.pageSlug);

  return renderPage(req, res, page);
});

/**
 * GET /p/<url>
 * Legacy URL (column `pages.url`) redirected permanently to the new `/<slug>`
 * URL. The route is a regex, so `req.params[0]` holds the whole matched path.
 */
const legacy = asyncHandler(async (req, res) => {
  const matched = req.params[0] || req.path;
  let decoded = matched;

  try {
    decoded = decodeURIComponent(matched);
  } catch (error) {
    decoded = matched;
  }

  const identifier = decoded
    .replace(/^\/+/, '')
    .replace(/^p\/+/, '')
    .replace(/\/+$/, '');

  const page = await findPublicPage(identifier);

  return res.redirect(301, pageHref(page));
});

/**
 * GET /post
 * Published post list + search + pagination.
 * Content lives in the `post` table, navigation comes from the `pages` table.
 */
const postList = asyncHandler(async (req, res) => {
  const { page, limit, offset } = getPagination(req.query, { defaultLimit: 6, maxLimit: 24 });
  const search = cleanText(req.query.search || '');
  const category = cleanText(req.query.category || '').slice(0, 250);

  const { rows, total } = await postModel.findAll({
    limit,
    offset,
    status: 1,
    search,
    category,
  });

  const locals = await postViewLocals(req, res, {
    title: 'Post',
    posts: rows,
    search,
    category,
    pagination: buildMeta({ page, limit, total }),
  });

  return sendView(req, res, 'posts', locals);
});

/**
 * GET /post/:slug
 * Post detail (published only for visitors), plus the parent page and other
 * posts of the same page.
 */
const postDetail = asyncHandler(async (req, res) => {
  const post = await postModel.findBySlug(req.params.slug);

  if (!post || post.status !== 1) {
    throw new HttpError(404, 'Post tidak ditemukan');
  }

  const page = post.pagesId ? await pageModel.findById(post.pagesId) : null;
  const related = await findRelated(post.pagesId, post.id);

  const locals = await postViewLocals(req, res, {
    title: cleanText(post.title),
    post,
    page: page && page.status !== 0 && page.presence === 1 ? page : null,
    related,
  });

  return sendView(req, res, 'posts', locals);
});

/**
 * GET /<pageSlug>/<postSlug>
 * Canonical content URL: first segment = `pages.slug`, second segment =
 * `post.slug` of that page (`post.pagesId = pages.id`). A post from another
 * page or a post that is not published yet is treated as missing (404).
 */
const postDetailByPage = asyncHandler(async (req, res) => {
  const page = await findPublicPage(req.params.pageSlug);
  const post = await postModel.findBySlug(req.params.postSlug, { pagesId: page.id });

  if (!post || post.status !== 1) {
    throw new HttpError(404, 'Post tidak ditemukan');
  }

  const related = await findRelated(page.id, post.id);

  const locals = await postViewLocals(req, res, {
    title: cleanText(post.title),
    post,
    page,
    related,
  });

  return sendView(req, res, 'posts', locals);
});

module.exports = {
  landing,
  pageDetail,
  legacy,
  postList,
  postDetail,
  postDetailByPage,
  renderPage,
  findPublicPage,
};
