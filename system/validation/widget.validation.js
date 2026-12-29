const { body, param } = require('express-validator');

/**
 * Validation rules for the /api/v1/widgets endpoints.
 * Kept out of the router so `system/router/api/widget.router.js` only holds paths and the
 * middleware order (see the convention in AI-AGENT/agent-server.md).
 */

/** 0/1 flag columns: status. */
const flagRule = (field) => body(field)
  .optional()
  .isIn([0, 1, '0', '1']).withMessage(`${field} must be 0 or 1`)
  .toInt();

/** varchar(250) columns that the controller strips from HTML. */
const textRule = (field) => body(field)
  .optional({ values: 'falsy' })
  .isString().withMessage(`${field} must be text`)
  .trim()
  .isLength({ max: 250 }).withMessage(`${field} must be at most 250 characters`);

/** publishedDate accepts ISO 8601 ("2026-01-31T10:00:00Z") or MySQL DATETIME. */
const publishedDateRule = body('publishedDate')
  .optional({ values: 'falsy' })
  .custom((value) => {
    const normalized = String(value).replace(' ', 'T');
    if (Number.isNaN(new Date(normalized).getTime())) {
      throw new Error('publishedDate must be a valid date');
    }
    return true;
  });

/** Optional fields shared by create and update. */
const optionalFieldRules = [
  body('pagesId').optional().isInt({ min: 0 }).withMessage('pagesId must be a number >= 0').toInt(),
  textRule('title'),
  textRule('href'),
  body('sorting').optional().isInt({ min: 0, max: 32767 }).withMessage('sorting must be a number between 0 and 32767').toInt(),
  flagRule('status'),
  publishedDateRule,
  body('h1').optional().isString().withMessage('h1 must be text'),
  body('h2').optional().isString().withMessage('h2 must be text'),
  body('h3').optional().isString().withMessage('h3 must be text'),
  body('h4').optional().isString().withMessage('h4 must be text'),
  body('h5').optional().isString().withMessage('h5 must be text'),
  body('h6').optional().isString().withMessage('h6 must be text'),
  body('img').optional().isString().withMessage('img must be text'),
  body('content').optional().isString().withMessage('content must be text'),
];

/** :id param for the widget detail, update, and delete endpoints. */
const idRule = [
  param('id').isInt({ min: 1 }).withMessage('Widget id must be a number').toInt(),
];

/** POST /api/v1/widgets - category required, everything else optional. */
const createRules = [
  body('category')
    .trim()
    .notEmpty().withMessage('Widget category is required')
    .isLength({ max: 250 }).withMessage('Widget category must be at most 250 characters'),
  ...optionalFieldRules,
];

/** PUT /api/v1/widgets/:id - every field optional (partial update). */
const updateRules = [
  body('category')
    .optional()
    .trim()
    .notEmpty().withMessage('Widget category cannot be empty')
    .isLength({ max: 250 }).withMessage('Widget category must be at most 250 characters'),
  ...optionalFieldRules,
];

/**
 * PUT /api/v1/widgets/sorting - saves the widget order per category.
 * Body: `{ category, items: [{ id, sorting }] }`; every item needs an id and
 * a sorting value of 0-32767 (the `widget.sorting` column is a SMALLINT).
 */
const sortingRules = [
  body('category')
    .trim()
    .notEmpty().withMessage('Widget category is required')
    .isLength({ max: 250 }).withMessage('Widget category must be at most 250 characters'),
  body('items')
    .isArray({ min: 1 }).withMessage('items must be an array with at least 1 widget'),
  body('items.*.id')
    .exists().withMessage('widget id is required')
    .isInt({ min: 1 }).withMessage('widget id must be a number >= 1')
    .toInt(),
  body('items.*.sorting')
    .exists().withMessage('widget sorting is required')
    .isInt({ min: 0, max: 32767 }).withMessage('sorting must be a number between 0 and 32767')
    .toInt(),
];

module.exports = {
  idRule,
  optionalFieldRules,
  createRules,
  updateRules,
  sortingRules,
};
