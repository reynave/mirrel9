const express = require('express');
const authController = require('../../controller/web/auth.controller');

const router = express.Router();

// Login website satu pintu di CMS Angular (mirrel9-cms-ng21):
// - GET /login  -> redirect ke `<CMS_URL>/login`
// - session website (req.session.user) disimpan CMS lewat POST /api/v1/auth/session
router.get('/login', authController.redirectToLogin);

// POST /logout -> hapus session website, lalu lanjut logout JWT di CMS
router.post('/logout', authController.logout);

module.exports = router;

