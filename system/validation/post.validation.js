const { body, param, query } = require('express-validator');

/**
 * Validation rules for the /api/v1/posts endpoints.
 * Kept out of the router so `system/router/api/post.router.js` only holds paths and the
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

/** GET /api/v1/posts - post list filters + pagination. */
const listRules = [
  query('page').optional().isInt({ min: 1 }).withMessage('page must be at least 1').toInt(),
  query('limit').optional().isInt({ min: 1, max: 100 }).withMessage('limit must be between 1 and 100').toInt(),
  query('status').optional().isIn(['0', '1', 'all']).withMessage("status must be '0', '1', or 'all'"),
  query('pagesId').optional().isInt({ min: 0 }).withMessage('pagesId must be a number >= 0').toInt(),
  query('usersGroupId').optional().isInt({ min: 0 }).withMessage('usersGroupId must be a number >= 0').toInt(),
  query('category').optional().trim().isLength({ max: 250 }).withMessage('category must be at most 250 characters'),
  query('search').optional().trim().isLength({ max: 100 }).withMessage('search must be at most 100 characters'),
];

/** :id param for the detail, update, and delete endpoints. */
const idRule = [
  param('id').isInt({ min: 1 }).withMessage('Post id must be a number').toInt(),
];

/** Optional fields shared by create and update. */
const optionalFieldRules = [
  body('slug')
    .optional({ values: 'falsy' })
    .trim()
    .matches(/^[a-zA-Z0-9\s\-_]+$/).withMessage('Slug may only contain letters, numbers, spaces, hyphens, and underscores')
    .isLength({ max: 250 }).withMessage('Slug must be at most 250 characters'),
  textRule('category'),
  body('usersGroupId').optional().isInt({ min: 0 }).withMessage('usersGroupId must be a number >= 0').toInt(),
  body('pagesId').optional().isInt({ min: 0 }).withMessage('pagesId must be a number >= 0').toInt(),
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

/** POST /api/v1/posts - title required, everything else optional. */
const createRules = [
  body('title')
    .trim()
    .notEmpty().withMessage('Post title is required')
    .isLength({ max: 250 }).withMessage('Post title must be at most 250 characters'),
  ...optionalFieldRules,
];

/** PUT /api/v1/posts/:id - every field optional (partial update). */
const updateRules = [
  body('title')
    .optional()
    .trim()
    .notEmpty().withMessage('Post title cannot be empty')
    .isLength({ max: 250 }).withMessage('Post title must be at most 250 characters'),
  ...optionalFieldRules,
];

module.exports = {
  listRules,
  idRule,
  optionalFieldRules,
  createRules,
  updateRules,
};
