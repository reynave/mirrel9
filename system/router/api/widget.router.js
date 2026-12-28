const express = require('express');
const widgetController = require('../../controller/api/widget.controller');
const { authenticateSessionOrToken, authorize } = require('../../middleware/auth.middleware');
const validate = require('../../middleware/validate.middleware');
const {
  idRule,
  createRules,
  updateRules,
  sortingRules,
} = require('../../validation/widget.validation');

const router = express.Router();

// Semua route widget butuh role admin/editor (session /login atau Bearer token).
router.use(authenticateSessionOrToken, authorize('admin', 'editor'));

router.post('/', createRules, validate, widgetController.create);
// Detail satu widget untuk layar edit CMS (`/widgets/:id`).
router.get('/:id', idRule, validate, widgetController.detail);
// Simpan urutan widget hasil drag & drop: `sorting` di-update per `category`.
// Dideklarasikan sebelum `PUT /:id` supaya `/sorting` tidak dibaca sebagai id.
router.put('/sorting', sortingRules, validate, widgetController.updateSorting);
router.put('/:id', idRule, updateRules, validate, widgetController.update);
// Hapus satu widget; tombol `.mirrel9-delete-handle` di widget grid hanya tampil saat login.
router.delete('/:id', idRule, validate, widgetController.remove);

module.exports = router;
