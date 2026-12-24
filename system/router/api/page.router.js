const express = require('express');
const pageController = require('../../controller/api/page.controller');
const { authenticate, optionalAuthenticate, authorize } = require('../../middleware/auth.middleware');
const validate = require('../../middleware/validate.middleware');
const { listRules, idRule, createRules, updateRules } = require('../../validation/page.validation');

const router = express.Router();

// Baca (publik: status=1 & presence=1; user login: semua + filter)
router.get('/', optionalAuthenticate, listRules, validate, pageController.list);
// Konten milik satu halaman (relasi pages.id = post.pagesId, 1 to many)
router.get('/:id/posts', optionalAuthenticate, idRule, listRules, validate, pageController.posts);
// Widget milik satu halaman (relasi pages.id = widget.pagesId, 1 to many)
router.get('/:id/widgets', optionalAuthenticate, idRule, listRules, validate, pageController.widgets);
router.get('/:id', optionalAuthenticate, idRule, validate, pageController.detail);

// Tulis (admin, editor)
router.post('/', authenticate, authorize('admin', 'editor'), createRules, validate, pageController.create);
router.put('/:id', authenticate, authorize('admin', 'editor'), idRule, updateRules, validate, pageController.update);
router.delete('/:id', authenticate, authorize('admin', 'editor'), idRule, validate, pageController.remove);

module.exports = router;
