const express = require('express');
const { body } = require('express-validator');
const authController = require('../../controller/api/auth.controller');
const { authenticate } = require('../../middleware/auth.middleware');
const validate = require('../../middleware/validate.middleware');

const router = express.Router();

const registerRules = [
  body('name')
    .trim()
    .notEmpty().withMessage('Nama wajib diisi')
    .isLength({ min: 3, max: 100 }).withMessage('Nama harus 3-100 karakter'),
  body('email')
    .trim()
    .notEmpty().withMessage('Email wajib diisi')
    .isEmail().withMessage('Format email tidak valid')
    .normalizeEmail(),
  body('password')
    .notEmpty().withMessage('Password wajib diisi')
    .isLength({ min: 8 }).withMessage('Password minimal 8 karakter'),
];

const loginRules = [
  body('email')
    .trim()
    .notEmpty().withMessage('Email wajib diisi')
    .isEmail().withMessage('Format email tidak valid')
    .normalizeEmail(),
  body('password')
    .notEmpty().withMessage('Password wajib diisi'),
];

// POST /api/v1/auth/register
router.post('/register', registerRules, validate, authController.register);

// POST /api/v1/auth/login
router.post('/login', loginRules, validate, authController.login);

// GET /api/v1/auth/me
router.get('/me', authenticate, authController.profile);

// POST /api/v1/auth/logout
router.post('/logout', authenticate, authController.logout);

// POST /api/v1/auth/session — simpan session website (cookie mirrel9.sid) dari Bearer token CMS
router.post('/session', authenticate, authController.createSession);

// DELETE /api/v1/auth/session — hapus session website (dipanggil layar logout CMS)
router.delete('/session', authController.destroySession);

module.exports = router;
