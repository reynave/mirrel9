const express = require('express');
const apiRouter = require('./api');
const webRouter = require('./web');

const router = express.Router();

// REST API v1
router.use('/api/v1', apiRouter);

// REST API v1 for pages (insert, update, delete) -> router/api/page.router.js

// Halaman website (EJS) + /login (redirect ke login CMS Angular) dan /logout
// (route-nya ada di router/web/index.js -> router/web/auth.router.js)
router.use('/', webRouter);

module.exports = router;
