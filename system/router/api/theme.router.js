const express = require('express');
const themeController = require('../../controller/api/theme.controller');
const { authenticateSessionOrToken, authorize } = require('../../middleware/auth.middleware');

const router = express.Router();

// Semua route theme butuh role admin/editor (session /login atau Bearer token).
router.use(authenticateSessionOrToken, authorize('admin', 'editor'));

// GET /api/v1/themes - daftar file `themes/view/<name>.ejs` untuk pilihan `pages.themes`.
router.get('/', themeController.list);

module.exports = router;
