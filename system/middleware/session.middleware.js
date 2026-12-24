/**
 * Helper autentikasi berbasis session untuk halaman website (EJS).
 *
 * API tetap memakai JWT (middleware/auth.middleware.js), sedangkan form login
 * web menyimpan data user di `req.session.user` sehingga tidak perlu token di
 * browser. Session disetel di server.js.
 */

const SESSION_COOKIE_NAME = process.env.SESSION_COOKIE_NAME || 'mirrel9.sid';
const LOGIN_PATH = '/login';

/** Default umur login session dalam jam (168 jam = 7 hari, sama dengan JWT_EXPIRES_IN=7d). */
const DEFAULT_SESSION_EXPIRES_HOURS = 168;

/** Nilai `SameSite` cookie session yang didukung browser. */
const SESSION_SAMESITE_VALUES = ['lax', 'strict', 'none'];

/** `SameSite` cookie session default (aman untuk login halaman normal, anti CSRF). */
const DEFAULT_SESSION_SAMESITE = 'lax';

/**
 * Nilai `SameSite` cookie session dari `SESSION_COOKIE_SAMESITE` di `.env`
 * (`lax` | `strict` | `none`). Nilai kosong/tidak valid -> `lax`.
 *
 * Pakai `none` bila website harus tetap login di dalam <iframe> lintas-site
 * (mis. halaman luar di domain lain, bukan `localhost`/CMS). Browser mewajibkan
 * atribut `Secure` untuk `SameSite=None`; lihat `getSessionCookieOptions(req)`.
 *
 * @returns {'lax'|'strict'|'none'}
 */
function getSessionSameSite() {
  const value = String(process.env.SESSION_COOKIE_SAMESITE || '').trim().toLowerCase();
  return SESSION_SAMESITE_VALUES.includes(value) ? value : DEFAULT_SESSION_SAMESITE;
}

/**
 * Opsi cookie session `express-session` (dan `res.clearCookie`) untuk satu request.
 *
 * - `sameSite` `lax`/`strict`: `secure` aktif hanya saat `NODE_ENV=production`.
 * - `sameSite` `none`: cookie menjadi `SameSite=None; Secure` saat request HTTPS
 *   (`req.secure === true`, butuh `TRUST_PROXY` bila TLS diterminasi reverse proxy).
 *   Di koneksi HTTP biasa `express-session` menolak mengirim cookie `Secure`
 *   (tidak ada `Set-Cookie` sama sekali), sehingga opsi jatuh ke `SameSite=Lax`
 *   tanpa `Secure` agar login halaman normal tetap bekerja. Login di dalam
 *   <iframe> lintas-site baru aktif lewat HTTPS.
 *
 * @param {import('express').Request} [req]
 * @returns {{ httpOnly: boolean, secure: boolean, sameSite: 'lax'|'strict'|'none', path: string, maxAge: number }}
 */
function getSessionCookieOptions(req) {
  const sameSite = getSessionSameSite();
  const maxAge = getSessionMaxAgeMs();
  const isHttps = Boolean(req && req.secure === true);

  if (sameSite === 'none') {
    return {
      httpOnly: true,
      secure: isHttps,
      sameSite: isHttps ? 'none' : 'lax',
      path: '/',
      maxAge,
    };
  }

  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite,
    path: '/',
    maxAge,
  };
}

/**
 * Umur login session (cookie `express-session`) dalam jam, dari
 * `SESSION_EXPIRES_HOURS` di `.env`. Nilai tidak valid/kosong -> 168 jam.
 * Samakan nilainya dengan `JWT_EXPIRES_IN` (mis. `7d` = 168 jam).
 *
 * @returns {number} jam (positif)
 */
function getSessionExpiresHours() {
  const hours = Number(process.env.SESSION_EXPIRES_HOURS);
  if (Number.isFinite(hours) && hours > 0) return hours;
  return DEFAULT_SESSION_EXPIRES_HOURS;
}

/**
 * Umur login session dalam milidetik untuk `cookie.maxAge` express-session.
 *
 * @returns {number}
 */
function getSessionMaxAgeMs() {
  return Math.round(getSessionExpiresHours() * 60 * 60 * 1000);
}

/**
 * Menyalin data user dari session ke `res.locals.sessionUser` agar partial
 * (mis. navbar) bisa menampilkan status login tanpa mengubah setiap controller.
 *
 * @type {import('express').RequestHandler}
 */
function loadSessionUser(req, res, next) {
  res.locals.sessionUser = req.session && req.session.user ? req.session.user : null;
  next();
}

/**
 * Proteksi halaman web: tamu diarahkan ke /login dengan parameter `next`
 * berisi URL asal supaya setelah login bisa kembali ke halaman tersebut.
 *
 * @type {import('express').RequestHandler}
 */
function requireSessionUser(req, res, next) {
  if (req.session && req.session.user) return next();

  const target = req.originalUrl && req.originalUrl.startsWith('/') ? req.originalUrl : '/';
  return res.redirect(`${LOGIN_PATH}?next=${encodeURIComponent(target)}`);
}

module.exports = {
  SESSION_COOKIE_NAME,
  LOGIN_PATH,
  DEFAULT_SESSION_EXPIRES_HOURS,
  DEFAULT_SESSION_SAMESITE,
  getSessionExpiresHours,
  getSessionMaxAgeMs,
  getSessionSameSite,
  getSessionCookieOptions,
  loadSessionUser,
  requireSessionUser,
};
