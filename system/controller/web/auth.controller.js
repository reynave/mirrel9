const asyncHandler = require('../../helper/asyncHandler');
const { getCmsLoginUrl, getCmsLogoutUrl } = require('../../helper/cms');
const { destroySession } = require('../../middleware/session.middleware');

/**
 * GET /login
 *
 * Login website satu pintu di CMS Angular: route ini hanya mengalihkan ke
 * `<CMS_URL>/login`. Setelah login, CMS menyimpan session website lewat
 * `POST /api/v1/auth/session` (Bearer JWT), jadi tidak ada form login EJS.
 *
 * @type {import('express').RequestHandler}
 */
function redirectToLogin(req, res) {
  return res.redirect(getCmsLoginUrl());
}

/**
 * POST /logout
 *
 * Hapus session website (cookie `mirrel9.sid`) lalu lanjutkan ke layar logout
 * CMS Angular supaya JWT di browser juga ikut dihapus.
 */
const logout = asyncHandler(async (req, res) => {
  await destroySession(req, res);
  return res.redirect(getCmsLogoutUrl());
});

module.exports = {
  redirectToLogin,
  logout,
};
