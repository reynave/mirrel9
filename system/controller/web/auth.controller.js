const asyncHandler = require('../../helper/asyncHandler');
const { getCmsLoginUrl, getCmsLogoutUrl } = require('../../helper/cms');
const { destroySession } = require('../../middleware/session.middleware');

/**
 * GET /login
 *
 * Website login lives only in the Angular CMS: this route simply redirects to
 * `<CMS_URL>/login`. After logging in, the CMS stores the website session via
 * `POST /api/v1/auth/session` (Bearer JWT), so there is no EJS login form.
 *
 * @type {import('express').RequestHandler}
 */
function redirectToLogin(req, res) {
  return res.redirect(getCmsLoginUrl());
}

/**
 * POST /logout
 *
 * Destroys the website session (cookie `mirrel9.sid`) and then continues to the
 * Angular CMS logout screen so the JWT in the browser is removed as well.
 */
const logout = asyncHandler(async (req, res) => {
  await destroySession(req, res);
  return res.redirect(getCmsLogoutUrl());
});

module.exports = {
  redirectToLogin,
  logout,
};
