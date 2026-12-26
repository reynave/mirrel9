/**
 * URL halaman CMS Angular (login / logout) yang dipakai website.
 *
 * Website (EJS) tidak punya form login sendiri lagi: `GET /login` dan
 * `requireSessionUser` mengalihkan user ke layar login CMS Angular, lalu CMS
 * menyimpan session website lewat `POST /api/v1/auth/session` (Bearer JWT).
 *
 * Nilainya dibaca dari `CMS_URL` di `.env` (origin CMS tanpa slash akhir),
 * default `http://localhost:4200` (dev `ng serve`).
 */

const DEFAULT_CMS_URL = 'http://localhost:4200';

/**
 * Origin CMS Angular tanpa slash akhir. Nilai kosong -> default dev.
 *
 * @returns {string}
 */
function getCmsUrl() {
  const raw = String(process.env.CMS_URL || '').trim();
  if (!raw) return DEFAULT_CMS_URL;
  return raw.replace(/\/+$/, '');
}

/**
 * Halaman login CMS Angular (tujuan redirect `GET /login` / `requireSessionUser`).
 *
 * @returns {string}
 */
function getCmsLoginUrl() {
  return `${getCmsUrl()}/login`;
}

/**
 * Layar logout CMS Angular: layar ini juga menghapus JWT di browser, jadi
 * `POST /logout` website diarahkan ke sini setelah session server dihapus.
 *
 * @returns {string}
 */
function getCmsLogoutUrl() {
  return `${getCmsUrl()}/logout`;
}

module.exports = { DEFAULT_CMS_URL, getCmsUrl, getCmsLoginUrl, getCmsLogoutUrl };
