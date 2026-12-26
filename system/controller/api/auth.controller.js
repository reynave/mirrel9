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
 * Menyusun response autentikasi: token + data user.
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
    throw new HttpError(409, 'Email sudah terdaftar');
  }

  const user = await userModel.create({
    name: String(name).trim(),
    email: normalizedEmail,
    password: await hashPassword(password),
    role: 'user',
  });

  return created(res, buildAuthPayload(user), 'Registrasi berhasil');
});

/**
 * POST /api/v1/auth/login
 * Body: { email, password }
 */
const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;
  const user = await userModel.findByEmail(String(email).toLowerCase().trim());

  if (!user) throw new HttpError(401, 'Email atau password salah');

  const passwordMatches = await verifyPassword(password, user.password);
  if (!passwordMatches) throw new HttpError(401, 'Email atau password salah');

  const { password: _passwordHash, ...safeUser } = user;

  return success(res, buildAuthPayload(safeUser), 'Login berhasil');
});

/**
 * GET /api/v1/auth/me (butuh token)
 */
function profile(req, res) {
  return success(res, req.user, 'Profil user');
}

/**
 * POST /api/v1/auth/logout (butuh token)
 * JWT bersifat stateless, jadi logout cukup menghapus token di sisi client.
 */
function logout(req, res) {
  return success(res, null, 'Logout berhasil, silakan hapus token di sisi client');
}

/**
 * POST /api/v1/auth/session (butuh Bearer token)
 *
 * Satu-satunya endpoint penyimpan session website: CMS Angular memanggil ini
 * setelah `POST /api/v1/auth/login` supaya halaman EJS (`req.session.user`)
 * tahu user sudah login. Cookie `mirrel9.sid` disimpan browser karena CMS
 * mengirim request dengan `withCredentials: true`.
 */
const createSession = asyncHandler(async (req, res) => {
  const sessionUser = await storeSessionUser(req, req.user);

  return success(
    res,
    { user: sessionUser, sessionId: String(req.sessionID || '').slice(0, 8) },
    'Session website tersimpan',
  );
});

/**
 * DELETE /api/v1/auth/session
 *
 * Menghapus session website (dipanggil layar logout CMS). Token tidak wajib:
 * yang dihapus hanya session milik cookie pengirim, jadi logout tetap jalan
 * walau JWT sudah kedaluwarsa.
 */
const destroySession = asyncHandler(async (req, res) => {
  await destroyWebsiteSession(req, res);
  return success(res, null, 'Session website dihapus');
});

module.exports = { register, login, profile, logout, createSession, destroySession };
