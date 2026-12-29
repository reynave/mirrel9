const { success } = require('../../helper/response');
const { listPageViews } = require('../../helper/theme');

/**
 * GET /api/v1/themes
 * Names of the themes usable in the `pages.themes` column: the
 * `themes/view/<name>.ejs` files in the view root (no extension, sorted
 * alphabetically). Subfolders (`partials/`, `auth/`, `error/`) are skipped
 * because `resolvePageView` only resolves `themes/view/<name>.ejs`.
 */
function list(req, res) {
  return success(res, listPageViews(), 'Theme view list');
}

module.exports = { list };
