const express = require('express');
const webController = require('../../controller/web/web.controller');
const authRouter = require('./auth.router');
const { loadNavigation } = require('../../middleware/navigation.middleware');
const { loadSessionUser } = require('../../middleware/session.middleware');

const router = express.Router();

// Website login state (req.session.user -> res.locals.sessionUser) for every view
router.use(loadSessionUser);

// Navigation menu (table pages) available in every website view
router.use(loadNavigation);

// Website session authentication: /login (redirect to the Angular CMS login) and /logout.
// Must be mounted before the catch-all /:pageSlug so "login" is not resolved as a page slug.
router.use('/', authRouter);

// Landing page -> pages where landingPage = 1 (fallback: view/home.ejs)
router.get('/', webController.landing);

// Content: post list & detail (table post) - legacy/general URL, kept for compatibility
router.get('/post', webController.postList);
router.get('/post/:slug', webController.postDetail);

// Legacy navigator page URL: /p/<url> -> permanent redirect to /<slug>
router.get(/^\/p\/.+$/, webController.legacy);

// Content per page: /<pageSlug>/<postSlug>
// example: /berita/panduan-cepat-rest-api-dengan-jwt
router.get('/:pageSlug/:postSlug', webController.postDetailByPage);

// Navigator page: /<slug> (pages where slug = ...)
// example: /berita, /tentang-kami. Registered last because it catches any
// single segment; the slugs "post", "artikel", "p", "login", "logout" and
// "akun" are already used by the routes above and must not become page slugs.
router.get('/:pageSlug', webController.pageDetail);

module.exports = router;
