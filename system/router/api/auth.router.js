const express = require('express');
const { body } = require('express-validator');
const authController = require('../../controller/api/auth.controller');
const { authenticate } = require('../../middleware/auth.middleware');
const validate = require('../../middleware/validate.middleware');

const router = express.Router();

const registerRules = [
  body('name')
    .trim()
    .notEmpty().withMessage('Name is required')
    .isLength({ min: 3, max: 100 }).withMessage('Name must be 3-100 characters'),
  body('email')
    .trim()
    .notEmpty().withMessage('Email is required')
    .isEmail().withMessage('Invalid email format')
    .normalizeEmail(),
  body('password')
    .notEmpty().withMessage('Password is required')
    .isLength({ min: 8 }).withMessage('Password must be at least 8 characters'),
];

const loginRules = [
  body('email')
    .trim()
    .notEmpty().withMessage('Email is required')
    .isEmail().withMessage('Invalid email format')
    .normalizeEmail(),
  body('password')
    .notEmpty().withMessage('Password is required'),
];

// POST /api/v1/auth/register
router.post('/register', registerRules, validate, authController.register);

// POST /api/v1/auth/login
router.post('/login', loginRules, validate, authController.login);

// GET /api/v1/auth/me
router.get('/me', authenticate, authController.profile);

// POST /api/v1/auth/logout
router.post('/logout', authenticate, authController.logout);

// POST /api/v1/auth/session - stores the website session (cookie mirrel9.sid) from the CMS Bearer token
router.post('/session', authenticate, authController.createSession);

// DELETE /api/v1/auth/session - destroys the website session (called by the CMS logout screen)
router.delete('/session', authController.destroySession);

module.exports = router;
