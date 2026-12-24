const { success } = require('../../helper/response');
const { listPageViews } = require('../../helper/theme');

/**
 * GET /api/v1/themes
 * Daftar nama tema yang bisa dipakai kolom `pages.themes`: file
 * `themes/view/<name>.ejs` di root folder view (tanpa ekstensi, terurut
 * alfabetis). Subfolder (`partials/`, `auth/`, `error/`) tidak ikut karena
 * `resolvePageView` hanya me-resolve `themes/view/<name>.ejs`.
 */
function list(req, res) {
  return success(res, listPageViews(), 'Daftar theme view');
}

module.exports = { list };
