const { body, query } = require('express-validator');
const { folderProblem, nameProblem } = require('../helper/storage');

/**
 * Validation rules for the CMS file manager (`/api/v1/files`).
 *
 * `folder` is always optional: an empty/omitted value means the storage root
 * (`server/public/upload`). Path syntax rules live in `system/helper/storage.js`
 * so the validator and the controller share one source of truth (which also
 * blocks `../`, absolute paths, backslashes, and reserved Windows characters).
 */

/** Maximum number of file names accepted by one `DELETE /api/v1/files` request. */
const MAX_DELETE_NAMES = 50;

/**
 * Optional `folder` field on the given express-validator source (`body`/`query`).
 *
 * @param {Function} source
 */
function folderField(source) {
  return source('folder')
    .optional({ values: 'falsy' })
    .bail()
    .custom((value) => {
      const problem = folderProblem(value);
      if (problem) throw new Error(problem);
      return true;
    });
}

/**
 * Rule chain for one name field (`name` / `newName`).
 *
 * @param {string} field
 */
function nameField(field) {
  return body(field)
    .exists({ values: 'falsy' })
    .withMessage(`${field} is required`)
    .bail()
    .custom((value) => {
      const problem = nameProblem(value);
      if (problem) throw new Error(problem);
      return true;
    });
}

/** `GET /api/v1/files?folder=images` */
const listRules = [folderField(query)];

/** `POST /api/v1/files` - multipart; `folder` is the text part parsed by multer. */
const uploadRules = [folderField(body)];

/** `POST /api/v1/files/folders` */
const createFolderRules = [folderField(body), nameField('name')];

/** `PUT /api/v1/files` */
const renameRules = [folderField(body), nameField('name'), nameField('newName')];

/** `DELETE /api/v1/files` */
const deleteRules = [
  folderField(body),
  body('names')
    .exists()
    .withMessage('names is required')
    .bail()
    .isArray({ min: 1, max: MAX_DELETE_NAMES })
    .withMessage(`names must be an array of 1 to ${MAX_DELETE_NAMES} file names`)
    .bail(),
  body('names.*').custom((value) => {
    const problem = nameProblem(value);
    if (problem) throw new Error(problem);
    return true;
  }),
];

module.exports = {
  MAX_DELETE_NAMES,
  listRules,
  uploadRules,
  createFolderRules,
  renameRules,
  deleteRules,
};
