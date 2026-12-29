const HttpError = require('../helper/httpError');
const { verifyToken } = require('../helper/jwt');
const userModel = require('../model/user.model');

const ALLOWED_ROLES = ['admin', 'editor', 'user'];

function extractToken(req) {
  const header = req.headers.authorization || '';
  if (header.toLowerCase().startsWith('bearer ')) {
    return header.slice(7).trim();
  }
  return null;
}

/**
 * Turns a token into its payload. JWT errors are mapped to HttpError 401.
 */
function decodeToken(token) {
  try {
    return verifyToken(token);
  } catch (error) {
    const message = error.name === 'TokenExpiredError'
      ? 'Token has expired, please log in again'
      : 'Invalid token';
    throw new HttpError(401, message);
  }
}

/**
 * Login-required middleware (Bearer token).
 */
async function authenticate(req, res, next) {
  try {
    const token = extractToken(req);
    if (!token) throw new HttpError(401, 'Access token not found');

    const payload = decodeToken(token);
    const user = await userModel.findById(payload.sub);
    if (!user) throw new HttpError(401, 'The user that owns the token was not found');

    req.user = user;
    return next();
  } catch (error) {
    return next(error);
  }
}

/**
 * Optional middleware: when the token is valid `req.user` is filled; otherwise
 * the request continues as a guest. Used by public endpoints whose behaviour
 * differs for a logged-in user.
 */
async function optionalAuthenticate(req, res, next) {
  const token = extractToken(req);
  if (!token) return next();

  try {
    const payload = decodeToken(token);
    const user = await userModel.findById(payload.sub);
    if (user) req.user = user;
  } catch (error) {
    // A wrong/expired token on a public endpoint is simply ignored.
  }

  return next();
}

/**
 * Login-required middleware for endpoints used by website pages and REST API
 * clients: uses the Bearer token when present, otherwise the session cookie
 * (`req.session.user` stored by the login bridge) when there is no
 * Authorization header. The user role is re-read from the database so role
 * changes take effect immediately.
 */
async function authenticateSessionOrToken(req, res, next) {
  if (extractToken(req)) return authenticate(req, res, next);

  try {
    const sessionUser = req.session && req.session.user;
    if (!sessionUser || !sessionUser.id) {
      throw new HttpError(401, 'Please log in first');
    }

    const user = await userModel.findById(sessionUser.id);
    if (!user) throw new HttpError(401, 'The user in the session was not found');

    req.user = user;
    return next();
  } catch (error) {
    return next(error);
  }
}

/**
 * Role restriction middleware.
 *
 * @param {...string} roles - allowed roles, e.g. authorize('admin', 'editor')
 */
function authorize(...roles) {
  const allowed = roles.flat().filter((role) => ALLOWED_ROLES.includes(role));

  return function authorizeRole(req, res, next) {
    if (!req.user) return next(new HttpError(401, 'Authentication required'));
    if (!allowed.length || allowed.includes(req.user.role)) return next();
    return next(new HttpError(403, 'Your role is not allowed to perform this action'));
  };
}

module.exports = { authenticate, authenticateSessionOrToken, optionalAuthenticate, authorize };
