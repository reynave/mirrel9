const { validationResult } = require('express-validator');
const asyncHandler = require('../../helper/asyncHandler');
const userModel = require('../../model/user.model');
const { verifyPassword } = require('../../helper/password');
const { SESSION_COOKIE_NAME, getSessionCookieOptions } = require('../../middleware/session.middleware');

const LOGIN_VIEW = 'auth/login';

/**
 * Hanya izinkan redirect internal (mis. "/akun"). Parameter `next` tidak boleh
 * dipakai untuk open redirect ke domain lain, dan tidak boleh kembali ke /login.
 *
 * @param {string} value
 * @param {string} fallback
 * @returns {string}
 */
function safeNext(value, fallback = '/') {
  const target = String(value || '').trim();
  if (!target.startsWith('/') || target.startsWith('//')) return fallback;
  if (target === '/login' || target.startsWith('/login?')) return fallback;
  return target;
}

/**
 * Mengubah hasil express-validator menjadi objek { field: pesan } agar view
 * cukup mengecek `errors.email` / `errors.password`.
 *
 * @param {import('express-validator').Result} result
 * @returns {Record<string, string>}
 */
function collectErrors(result) {
  return result.array({ onlyFirstError: true }).reduce((errors, error) => {
    if (!errors[error.path]) errors[error.path] = error.msg;
    return errors;
  }, {});
}

/**
 * Render ulang form login (dipakai untuk GET, error validasi, dan gagal login).
 *
 * @param {import('express').Response} res
 * @param {{ status?: number, errors?: Record<string, string>, values?: { email?: string }, nextTarget?: string, alert?: { type: 'error'|'success', title: string, message: string }|null }} options
 */
function renderLogin(res, {
  status = 200,
  errors = {},
  values = {},
  nextTarget = '',
  alert = null,
} = {}) {
  return res.status(status).render(LOGIN_VIEW, {
    title: 'Masuk',
    errors,
    values,
    nextTarget,
    alert,
  });
}

/**
 * GET /login
 * Menampilkan form login. User yang sudah punya session langsung dialihkan.
 */
function form(req, res) {
  const nextTarget = safeNext(req.query.next, '');

  if (req.session && req.session.user) {
    return res.redirect(nextTarget || '/akun');
  }

  const alert = req.query.logout === '1'
    ? {
      type: 'success',
      title: 'Anda sudah keluar',
      message: 'Session login di server sudah dihapus, silakan masuk lagi bila perlu.',
    }
    : null;

  return renderLogin(res, { values: { email: '' }, nextTarget, alert });
}

/**
 * POST /login
 * Body: { email, password, next? }
 *
 * Alur: validasi -> cari user di tabel `users` -> cocokkan bcrypt ->
 * regenerate session (cegah session fixation) -> simpan `req.session.user`.
 */
const login = asyncHandler(async (req, res, next) => {
  const values = { email: String(req.body.email || '').trim().toLowerCase() };
  const nextTarget = safeNext(req.body.next, '');
  const result = validationResult(req);

  if (!result.isEmpty()) {
    return renderLogin(res, {
      status: 422,
      errors: collectErrors(result),
      values,
      nextTarget,
      alert: {
        type: 'error',
        title: 'Periksa kembali data Anda',
        message: 'Email dan password wajib diisi dengan format yang benar.',
      },
    });
  }

  let user;

  try {
    user = await userModel.findByEmail(values.email);
  } catch (error) {
    console.error('[WEB] Login gagal mengambil user:', error.code || error.message);
    return renderLogin(res, {
      status: 503,
      values,
      nextTarget,
      alert: {
        type: 'error',
        title: 'Database belum siap',
        message: 'Pastikan MySQL berjalan, lalu jalankan "npm run db:setup".',
      },
    });
  }

  const passwordMatches = user ? await verifyPassword(req.body.password, user.password) : false;

  if (!passwordMatches) {
    return renderLogin(res, {
      status: 401,
      values,
      nextTarget,
      alert: {
        type: 'error',
        title: 'Login gagal',
        message: 'Email atau password salah.',
      },
    });
  }

  // Session ID baru setelah login: cookie lama tidak bisa dipakai ulang.
  return req.session.regenerate((regenerateError) => {
    if (regenerateError) return next(regenerateError);

    // Hanya data yang aman ditampilkan; hash password tidak pernah masuk session.
    req.session.user = {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      loginAt: new Date().toISOString(),
    };

    return req.session.save((saveError) => {
      if (saveError) return next(saveError);
      return res.redirect(nextTarget || '/akun');
    });
  });
});

/**
 * POST /logout
 * Menghapus session di server lalu cookie-nya di browser.
 */
function logout(req, res, next) {
  if (!req.session) return res.redirect('/');

  return req.session.destroy((error) => {
    if (error) return next(error);

    // Atribut sama dengan cookie session (secure/sameSite, tanpa maxAge) supaya
    // browser mau menghapus cookie juga saat logout dari dalam <iframe> lintas-site.
    const { maxAge, ...cookieOptions } = getSessionCookieOptions(req);
    res.clearCookie(SESSION_COOKIE_NAME, cookieOptions);
    return res.redirect('/login?logout=1');
  });
}

/**
 * GET /akun
 * Contoh halaman yang dilindungi `requireSessionUser`; menampilkan isi session.
 */
function account(req, res) {
  return res.render('auth/account', {
    title: 'Akun Saya',
    sessionId: String(req.sessionID || '').slice(0, 8),
  });
}

module.exports = {
  form,
  login,
  logout,
  account,
  safeNext,
};
