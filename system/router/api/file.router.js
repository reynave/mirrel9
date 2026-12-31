const express = require('express');
const fileController = require('../../controller/api/file.controller');
const { authenticateSessionOrToken, authorize } = require('../../middleware/auth.middleware');
const validate = require('../../middleware/validate.middleware');
const { uploadFiles } = require('../../middleware/upload.middleware');
const {
  listRules,
  uploadRules,
  createFolderRules,
  renameRules,
  deleteRules,
} = require('../../validation/file.validation');

const router = express.Router();

// File manager on `server/public/upload`: admin/editor only, accepting the same
// Bearer JWT or website session cookie as `/api/v1/uploads`.
router.use(authenticateSessionOrToken, authorize('admin', 'editor'));

// Folder tree for the sidebar: GET /api/v1/files/folders
router.get('/folders', fileController.folders);

// Files of one folder: GET /api/v1/files?folder=images (`folder` optional)
router.get('/', listRules, validate, fileController.list);

// Upload 1..10 files: POST /api/v1/files (multipart field `files`, text part `folder`).
// Multer parses the multipart body (including `folder`) before validation runs.
router.post('/', uploadFiles, uploadRules, validate, fileController.upload);

// Create one folder: POST /api/v1/files/folders
router.post('/folders', createFolderRules, validate, fileController.createFolder);

// Rename one file: PUT /api/v1/files
router.put('/', renameRules, validate, fileController.rename);

// Delete 1..n files: DELETE /api/v1/files
router.delete('/', deleteRules, validate, fileController.remove);

module.exports = router;
