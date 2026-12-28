const { body, param } = require('express-validator');

/**
 * Aturan validasi untuk endpoint /api/v1/widgets.
 * Dipisah dari router agar `system/router/api/widget.router.js` hanya berisi path dan
 * urutan middleware (lihat konvensi di doc/agent-server.md).
 */

/** Flag kolom 0/1: status. */
const flagRule = (field) => body(field)
  .optional()
  .isIn([0, 1, '0', '1']).withMessage(`${field} harus 0 atau 1`)
  .toInt();

/** Kolom varchar(250) yang dibersihkan dari HTML oleh controller. */
const textRule = (field) => body(field)
  .optional({ values: 'falsy' })
  .isString().withMessage(`${field} harus berupa teks`)
  .trim()
  .isLength({ max: 250 }).withMessage(`${field} maksimal 250 karakter`);

/** publishedDate menerima ISO 8601 ("2026-01-31T10:00:00Z") atau MySQL DATETIME. */
const publishedDateRule = body('publishedDate')
  .optional({ values: 'falsy' })
  .custom((value) => {
    const normalized = String(value).replace(' ', 'T');
    if (Number.isNaN(new Date(normalized).getTime())) {
      throw new Error('publishedDate harus tanggal yang valid');
    }
    return true;
  });

/** Field opsional yang dipakai bersama oleh create dan update. */
const optionalFieldRules = [
  body('pagesId').optional().isInt({ min: 0 }).withMessage('pagesId harus angka >= 0').toInt(),
  textRule('title'),
  textRule('href'),
  body('sorting').optional().isInt({ min: 0, max: 32767 }).withMessage('sorting harus angka 0-32767').toInt(),
  flagRule('status'),
  publishedDateRule,
  body('h1').optional().isString().withMessage('h1 harus berupa teks'),
  body('h2').optional().isString().withMessage('h2 harus berupa teks'),
  body('h3').optional().isString().withMessage('h3 harus berupa teks'),
  body('h4').optional().isString().withMessage('h4 harus berupa teks'),
  body('h5').optional().isString().withMessage('h5 harus berupa teks'),
  body('h6').optional().isString().withMessage('h6 harus berupa teks'),
  body('img').optional().isString().withMessage('img harus berupa teks'),
  body('content').optional().isString().withMessage('content harus berupa teks'),
];

/** Param :id untuk endpoint detail, update, dan hapus widget. */
const idRule = [
  param('id').isInt({ min: 1 }).withMessage('ID widget harus berupa angka').toInt(),
];

/** POST /api/v1/widgets - category wajib, sisanya opsional. */
const createRules = [
  body('category')
    .trim()
    .notEmpty().withMessage('Kategori widget wajib diisi')
    .isLength({ max: 250 }).withMessage('Kategori widget maksimal 250 karakter'),
  ...optionalFieldRules,
];

/** PUT /api/v1/widgets/:id - semua field opsional (partial update). */
const updateRules = [
  body('category')
    .optional()
    .trim()
    .notEmpty().withMessage('Kategori widget tidak boleh kosong')
    .isLength({ max: 250 }).withMessage('Kategori widget maksimal 250 karakter'),
  ...optionalFieldRules,
];

/**
 * PUT /api/v1/widgets/sorting - simpan urutan widget per category.
 * Body: `{ category, items: [{ id, sorting }] }`; semua item wajib punya id
 * dan nilai sorting 0-32767 (kolom `widget.sorting` bertipe SMALLINT).
 */
const sortingRules = [
  body('category')
    .trim()
    .notEmpty().withMessage('Kategori widget wajib diisi')
    .isLength({ max: 250 }).withMessage('Kategori widget maksimal 250 karakter'),
  body('items')
    .isArray({ min: 1 }).withMessage('items wajib berupa array minimal 1 widget'),
  body('items.*.id')
    .exists().withMessage('id widget wajib diisi')
    .isInt({ min: 1 }).withMessage('id widget harus angka >= 1')
    .toInt(),
  body('items.*.sorting')
    .exists().withMessage('sorting widget wajib diisi')
    .isInt({ min: 0, max: 32767 }).withMessage('sorting harus angka 0-32767')
    .toInt(),
];

module.exports = {
  idRule,
  optionalFieldRules,
  createRules,
  updateRules,
  sortingRules,
};
