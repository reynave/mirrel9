const { body, param, query } = require('express-validator');

/**
 * Validation rules for the /api/v1/pages endpoints.
 * Kept out of the router so `system/router/api/page.router.js` only holds paths and the
 * middleware order (see the convention in AI-AGENT/agent-server.md).
 */

/** 0/1 flag columns: ilock, landingPage, presence, hrefTargetBlank. */
const flagRule = (field) => body(field)
  .optional()
  .isIn([0, 1, '0', '1']).withMessage(`${field} must be 0 or 1`)
  .toInt();

/**
 * Three-state page status: 0 = Disable, 1 = Visible, 2 = Unlisted.
 * Kept separate from flagRule because `pages.status` has three states.
 */
const statusRule = (field) => body(field)
  .optional()
  .isIn([0, 1, 2, '0', '1', '2'])
  .withMessage(`${field} must be 0 (Disable), 1 (Visible), or 2 (Unlisted)`)
  .toInt();

/** varchar(250) text columns that the controller strips from HTML. */
const textRule = (field) => body(field)
  .optional({ values: 'falsy' })
  .isString().withMessage(`${field} must be text`)
  .trim()
  .isLength({ max: 250 }).withMessage(`${field} must be at most 250 characters`);

/** GET /api/v1/pages - page list filters + pagination. */
const listRules = [
  query('page').optional().isInt({ min: 1 }).withMessage('page must be at least 1').toInt(),
  query('limit').optional().isInt({ min: 1, max: 100 }).withMessage('limit must be between 1 and 100').toInt(),
  query('status').optional().isIn(['0', '1', '2', 'all']).withMessage("status must be '0', '1', '2', or 'all'"),
  query('presence').optional().isIn(['0', '1', 'all']).withMessage("presence must be '0', '1', or 'all'"),
  query('landingPage').optional().isIn(['0', '1', 'all']).withMessage("landingPage must be '0', '1', or 'all'"),
  query('pagesId').optional().isInt({ min: 0 }).withMessage('pagesId must be a number >= 0').toInt(),
  query('search').optional().trim().isLength({ max: 100 }).withMessage('search must be at most 100 characters'),
];

/** :id param for the detail, update, and delete endpoints. */
const idRule = [
  param('id').isInt({ min: 1 }).withMessage('Page id must be a number').toInt(),
];

/** Optional fields shared by create and update. */
const optionalFieldRules = [
  body('url')
    .optional({ values: 'falsy' })
    .trim()
    .matches(/^[a-zA-Z0-9\s\-_/]+$/).withMessage('URL may only contain letters, numbers, spaces, hyphens, underscores, and slashes')
    .isLength({ max: 250 }).withMessage('URL must be at most 250 characters'),
  body('slug')
    .optional({ values: 'falsy' })
    .trim()
    .matches(/^[a-zA-Z0-9\s\-_]+$/).withMessage('Slug may only contain letters, numbers, spaces, hyphens, and underscores')
    .isLength({ max: 250 }).withMessage('Slug must be at most 250 characters'),
  body('pagesId').optional().isInt({ min: 0 }).withMessage('pagesId must be a number >= 0').toInt(),
  body('post').optional().isInt({ min: 0 }).withMessage('post must be a number >= 0').toInt(),
  body('sorting').optional().isInt({ min: 0, max: 32767 }).withMessage('sorting must be a number between 0 and 32767').toInt(),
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

/** POST /api/v1/pages - name required, everything else optional. */
const createRules = [
  body('name')
    .trim()
    .notEmpty().withMessage('Page name is required')
    .isLength({ max: 250 }).withMessage('Page name must be at most 250 characters'),
  ...optionalFieldRules,
];

/** PUT /api/v1/pages/:id - every field optional (partial update). */
const updateRules = [
  body('name')
    .optional()
    .trim()
    .notEmpty().withMessage('Page name cannot be empty')
    .isLength({ max: 250 }).withMessage('Page name must be at most 250 characters'),
  ...optionalFieldRules,
];

module.exports = {
  listRules,
  idRule,
  optionalFieldRules,
  createRules,
  updateRules,
};
