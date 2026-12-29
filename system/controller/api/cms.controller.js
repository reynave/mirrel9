const asyncHandler = require('../../helper/asyncHandler');
const HttpError = require('../../helper/httpError');
const cmsModel = require('../../model/cms.model');
const { cleanHtml } = require('../../helper/sanitize');
const { success } = require('../../helper/response');

const SUPPORTED_HINT = 'posts, widgets, labels';

/**
 * Read the table configuration from the URL parameter or throw 422.
 *
 * @param {*} value
 * @returns {{ key: string, table: string, label: string, aliases: string[],
 *   fields: string[], touchUpdate: boolean }}
 */
function requireTable(value) {
  const config = cmsModel.resolveTable(value);
  if (!config) {
    throw new HttpError(422, `CMS table '${value}' is not supported. Use: ${SUPPORTED_HINT}`);
  }
  return config;
}

/**
 * Make sure the record exists.
 *
 * @param {{ key: string, label: string }} config
 * @param {number} id
 * @returns {Promise<object>}
 */
async function requireRecord(config, id) {
  const record = await cmsModel.findById(config.key, id);
  if (!record) throw new HttpError(404, `${config.label} not found`);
  return record;
}

/**
 * GET /api/v1/cms (admin/editor role)
 * CMS tables supported by the editor with their aliases and editor columns
 * (`fields`).
 */
function tables(req, res) {
  return success(res, cmsModel.supportedTables(), 'CMS tables supported by the editor');
}

/**
 * GET /api/v1/cms/:table/:id (admin/editor role)
 * Read one CMS record (e.g. table=posts for the `post` table).
 */
const detail = asyncHandler(async (req, res) => {
  const config = requireTable(req.params.table);
  const record = await requireRecord(config, req.params.id);

  return success(res, record, `${config.label} found`);
});

/**
 * PUT /api/v1/cms/:table/:id (admin/editor role)
 * Body: { content: "<p>HTML...</p>", field?: "content"|"title"|"h1".."h6" }
 *
 * `field` defaults to `content`. Only editor columns registered in
 * `cms.model` (`config.fields`) may be changed; e.g. the `post` and
 * `widget` tables accept `content`, `title`, `h1`..`h6`, while `label` only
 * accepts `content`.
 * HTML is cleaned by `cleanHtml()` before saving, exactly like
 * `PUT /api/v1/posts/:id`.
 */
const updateContent = asyncHandler(async (req, res) => {
  const config = requireTable(req.params.table);
  await requireRecord(config, req.params.id);

  const rawField = req.body.field == null || req.body.field === '' ? 'content' : req.body.field;
  const field = cmsModel.resolveField(config.key, rawField);
  if (!field) {
    throw new HttpError(
      422,
      `CMS field '${rawField}' is not supported for table ${config.table}. Use: ${config.fields.join(', ')}`,
    );
  }

  const content = cleanHtml(req.body.content);
  const record = await cmsModel.updateField(
    config.key,
    req.params.id,
    field,
    content,
    req.user ? req.user.id : 0,
  );

  return success(res, record, `${config.label} updated successfully`);
});

module.exports = { tables, detail, updateContent };

