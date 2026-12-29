const asyncHandler = require('../../helper/asyncHandler');
const HttpError = require('../../helper/httpError');
const userModel = require('../../model/user.model');
const { hashPassword, verifyPassword } = require('../../helper/password');
const { signToken, getExpiresIn } = require('../../helper/jwt');
const { success, created } = require('../../helper/response');
const {
  storeSessionUser,
  destroySession: destroyWebsiteSession,
} = require('../../middleware/session.middleware');

/**
 * Builds the authentication payload: token + user data.
 */
function buildAuthPayload(user) {
  const token = signToken({ sub: user.id, email: user.email, role: user.role });

  return {
    token,
    tokenType: 'Bearer',
    expiresIn: getExpiresIn(),
    user,
  };
}

/**
 * POST /api/v1/auth/register
 * Body: { name, email, password }
 */
const register = asyncHandler(async (req, res) => {
  const { name, email, password } = req.body;
  const normalizedEmail = String(email).toLowerCase().trim();

  if (await userModel.emailExists(normalizedEmail)) {
    throw new HttpError(409, 'Email is already registered');
  }

  const user = await userModel.create({
    name: String(name).trim(),
    email: normalizedEmail,
    password: await hashPassword(password),
    role: 'user',
  });

  return created(res, buildAuthPayload(user), 'Registration successful');
});

/**
 * POST /api/v1/auth/login
 * Body: { email, password }
 */
const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;
  const user = await userModel.findByEmail(String(email).toLowerCase().trim());

  if (!user) throw new HttpError(401, 'Invalid email or password');

  const passwordMatches = await verifyPassword(password, user.password);
  if (!passwordMatches) throw new HttpError(401, 'Invalid email or password');

  const { password: _passwordHash, ...safeUser } = user;

  return success(res, buildAuthPayload(safeUser), 'Login successful');
});

/**
 * GET /api/v1/auth/me (requires a token)
 */
function profile(req, res) {
  return success(res, req.user, 'User profile');
}

/**
 * POST /api/v1/auth/logout (requires a token)
 * JWT is stateless, so logging out only means dropping the token on the client side.
 */
function logout(req, res) {
  return success(res, null, 'Logout successful, please remove the token on the client side');
}

/**
 * POST /api/v1/auth/session (requires a Bearer token)
 *
 * The only endpoint that stores the website session: the Angular CMS calls it
 * after `POST /api/v1/auth/login` so EJS pages (`req.session.user`) know the
 * user is logged in. The browser stores the `mirrel9.sid` cookie because the
 * CMS sends the request with `withCredentials: true`.
 */
const createSession = asyncHandler(async (req, res) => {
  const sessionUser = await storeSessionUser(req, req.user);

  return success(
    res,
    { user: sessionUser, sessionId: String(req.sessionID || '').slice(0, 8) },
    'Website session stored',
  );
});

/**
 * DELETE /api/v1/auth/session
 *
 * Destroys the website session (called by the CMS logout screen). A token is
 * not required: only the session owned by the sending cookie is destroyed, so
 * logout still works when the JWT already expired.
 */
const destroySession = asyncHandler(async (req, res) => {
  await destroyWebsiteSession(req, res);
  return success(res, null, 'Website session removed');
});

module.exports = { register, login, profile, logout, createSession, destroySession };
