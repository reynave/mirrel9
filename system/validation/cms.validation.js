const { body, param } = require('express-validator');

/**
 * Validation rules for the global CMS REST API `/api/v1/cms`.
 * The alias list and field names must match the registry in
 * `system/model/cms.model.js` (per-table validation stays in the model/controller).
 */

const TABLE_ALIASES = ['post', 'posts', 'widget', 'widgets', 'label', 'labels'];

/** Editor columns that may be sent through the `field` body value (default `content`). */
const FIELD_NAMES = ['content', 'title', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6'];

/** :table param - table name or its plural alias. */
const tableParamRules = [
  param('table')
    .trim()
    .toLowerCase()
    .isIn(TABLE_ALIASES)
    .withMessage(`table must be one of: ${TABLE_ALIASES.join(', ')}`),
];

/** :id param - primary key of the CMS record. */
const idParamRules = [
  param('id')
    .isInt({ min: 1 })
    .withMessage('id must be an integer of at least 1')
    .toInt(),
];

/** Combined param validation for GET/PUT `/:table/:id`. */
const recordParamRules = [...tableParamRules, ...idParamRules];

/**
 * PUT body: `content` is required and must be a string (an empty string is allowed);
 * `field` is optional (default `content`).
 */
const updateRules = [
  body('content')
    .custom((value) => value !== undefined && value !== null)
    .withMessage('content is required')
    .bail()
    .isString()
    .withMessage('content must be text'),
  body('field')
    .optional()
    .isString()
    .withMessage('field must be text')
    .bail()
    .trim()
    .isIn(FIELD_NAMES)
    .withMessage(`field must be one of: ${FIELD_NAMES.join(', ')}`),
];

module.exports = {
  tableParamRules,
  idParamRules,
  recordParamRules,
  updateRules,
};
