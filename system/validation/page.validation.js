const { body, param, query } = require('express-validator');

/**
 * Aturan validasi untuk endpoint /api/v1/pages.
 * Dipisah dari router agar `system/router/api/page.router.js` hanya berisi path dan
 * urutan middleware (lihat konvensi di doc/agent-server.md).
 */

/** Flag kolom 0/1: ilock, landingPage, presence, hrefTargetBlank. */
const flagRule = (field) => body(field)
  .optional()
  .isIn([0, 1, '0', '1']).withMessage(`${field} harus 0 atau 1`)
  .toInt();

/**
 * Status halaman 3 nilai: 0 = Disable, 1 = Visible, 2 = Unlisted.
 * Dipisah dari flagRule karena `pages.status` punya tiga keadaan.
 */
const statusRule = (field) => body(field)
  .optional()
  .isIn([0, 1, 2, '0', '1', '2'])
  .withMessage(`${field} harus 0 (Disable), 1 (Visible), atau 2 (Unlisted)`)
  .toInt();

/** Kolom teks varchar(250) yang dibersihkan dari HTML oleh controller. */
const textRule = (field) => body(field)
  .optional({ values: 'falsy' })
  .isString().withMessage(`${field} harus berupa teks`)
  .trim()
  .isLength({ max: 250 }).withMessage(`${field} maksimal 250 karakter`);

/** GET /api/v1/pages - filter daftar halaman + pagination. */
const listRules = [
  query('page').optional().isInt({ min: 1 }).withMessage('Page minimal 1').toInt(),
  query('limit').optional().isInt({ min: 1, max: 100 }).withMessage('Limit antara 1-100').toInt(),
  query('status').optional().isIn(['0', '1', '2', 'all']).withMessage("Status harus '0', '1', '2', atau 'all'"),
  query('presence').optional().isIn(['0', '1', 'all']).withMessage("Presence harus '0', '1', atau 'all'"),
  query('landingPage').optional().isIn(['0', '1', 'all']).withMessage("landingPage harus '0', '1', atau 'all'"),
  query('pagesId').optional().isInt({ min: 0 }).withMessage('pagesId harus angka >= 0').toInt(),
  query('search').optional().trim().isLength({ max: 100 }).withMessage('Kata kunci maksimal 100 karakter'),
];

/** Param :id untuk endpoint detail, update, dan hapus. */
const idRule = [
  param('id').isInt({ min: 1 }).withMessage('ID halaman harus berupa angka').toInt(),
];

/** Field opsional yang dipakai bersama oleh create dan update. */
const optionalFieldRules = [
  body('url')
    .optional({ values: 'falsy' })
    .trim()
    .matches(/^[a-zA-Z0-9\s\-_/]+$/).withMessage('URL hanya boleh berisi huruf, angka, spasi, garis hubung, garis bawah, dan garis miring')
    .isLength({ max: 250 }).withMessage('URL maksimal 250 karakter'),
  body('slug')
    .optional({ values: 'falsy' })
    .trim()
    .matches(/^[a-zA-Z0-9\s\-_]+$/).withMessage('Slug hanya boleh berisi huruf, angka, spasi, garis hubung, dan garis bawah')
    .isLength({ max: 250 }).withMessage('Slug maksimal 250 karakter'),
  body('pagesId').optional().isInt({ min: 0 }).withMessage('pagesId harus angka >= 0').toInt(),
  body('post').optional().isInt({ min: 0 }).withMessage('post harus angka >= 0').toInt(),
  body('sorting').optional().isInt({ min: 0, max: 32767 }).withMessage('sorting harus angka 0-32767').toInt(),
  flagRule('ilock'),
  flagRule('landingPage'),
  statusRule('status'),
  flagRule('presence'),
  flagRule('hrefTargetBlank'),
  textRule('themes'),
  textRule('metadataDescription'),
  textRule('metadataKeywords'),
  textRule('metadataImage'),
  textRule('href'),
];

/** POST /api/v1/pages - name wajib, sisanya opsional. */
const createRules = [
  body('name')
    .trim()
    .notEmpty().withMessage('Nama halaman wajib diisi')
    .isLength({ max: 250 }).withMessage('Nama halaman maksimal 250 karakter'),
  ...optionalFieldRules,
];

/** PUT /api/v1/pages/:id - semua field opsional (partial update). */
const updateRules = [
  body('name')
    .optional()
    .trim()
    .notEmpty().withMessage('Nama halaman tidak boleh kosong')
    .isLength({ max: 250 }).withMessage('Nama halaman maksimal 250 karakter'),
  ...optionalFieldRules,
];

module.exports = {
  listRules,
  idRule,
  optionalFieldRules,
  createRules,
  updateRules,
};
