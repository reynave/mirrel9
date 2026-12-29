const db = require('./db');

/**
 * Model generik untuk REST API CMS global (`/api/v1/cms`).
 *
 * Hanya tabel + kolom editor (`fields`) yang terdaftar di sini yang boleh
 * dibaca/diubah lewat endpoint generik. Kolom yang boleh diubah:
 * - `post`   : `content` (editor utama), `title`, `h1`..`h6` (editor ringkas)
 * - `widget` : `content` (editor utama), `title`, `h1`..`h6` (editor ringkas)
 * - `label`  : `content`
 * Alias bentuk jamak (`posts`, `widgets`, `labels`) diterima supaya view bisa
 * memakai nama yang sama dengan endpoint khususnya
 * (mis. `mirrel-data-json="{table:'posts'}"`).
 */

const TABLES = [
  {
    key: 'post',
    table: 'post',
    label: 'Post',
    aliases: ['post', 'posts'],
    fields: ['content', 'title', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6'],
    touchUpdate: true,
  },
  {
    key: 'widget',
    table: 'widget',
    label: 'Widget',
    aliases: ['widget', 'widgets'],
    fields: ['content', 'title', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6'],
    touchUpdate: true,
  },
  {
    key: 'label',
    table: 'label',
    label: 'Label',
    aliases: ['label', 'labels'],
    fields: ['content'],
    touchUpdate: false,
  },
];

const ALIASES = new Map();
TABLES.forEach((config) => {
  config.aliases.forEach((alias) => ALIASES.set(alias, config));
});

/** camelCase column names must be wrapped in backticks in MySQL. */
const quote = (column) => `\`${column}\``;

/**
 * Cari konfigurasi tabel dari nama atau alias (case-insensitive).
 *
 * @param {*} value - nama tabel/alias, mis. "posts"
 * @returns {{ key: string, table: string, label: string, aliases: string[],
 *   fields: string[], touchUpdate: boolean }|null}
 */
function resolveTable(value) {
  const key = String(value == null ? '' : value).trim().toLowerCase();
  return ALIASES.get(key) || null;
}

/**
 * Validasi nama kolom editor untuk satu tabel. Nilai kosong/undefined memakai
 * `content` (perilaku lama).
 *
 * @param {string} tableName - nama tabel atau alias
 * @param {*} [value] - nama kolom, mis. "title"
 * @returns {string|null} nama kolom yang valid atau null
 */
function resolveField(tableName, value) {
  const config = resolveTable(tableName);
  if (!config) return null;

  const field = String(value == null || value === '' ? 'content' : value).trim();
  return config.fields.includes(field) ? field : null;
}

/**
 * Daftar tabel yang didukung editor CMS (untuk `GET /api/v1/cms`).
 *
 * @returns {Array<{ key: string, table: string, label: string, aliases: string[],
 *   contentField: string, fields: string[] }>}
 */
function supportedTables() {
  return TABLES.map(({ key, table, label, aliases, fields }) => ({
    key,
    table,
    label,
    aliases: [...aliases],
    contentField: 'content',
    fields: [...fields],
  }));
}

/**
 * Ambil satu record CMS berdasarkan id.
 *
 * @param {string} tableName - nama tabel atau alias
 * @param {number} id
 * @returns {Promise<object|null>}
 */
async function findById(tableName, id) {
  const config = resolveTable(tableName);
  if (!config) return null;

  const rows = await db.query(
    `SELECT * FROM ${quote(config.table)} WHERE \`id\` = ? LIMIT 1`,
    [id],
  );

  return rows[0] || null;
}

/**
 * Update satu kolom editor (`field`) pada satu record CMS. Tabel `post`/`widget`
 * juga mencatat `updateBy` + `updateDate`; tabel `label` tidak punya kolom audit.
 *
 * @param {string} tableName - nama tabel atau alias
 * @param {number} id
 * @param {string} field - nama kolom yang diizinkan (`config.fields`)
 * @param {string} content - HTML yang sudah dibersihkan `cleanHtml()`
 * @param {number} [userId] - user yang menyimpan (req.user.id)
 * @returns {Promise<object|null>} record terbaru atau null bila tabel/kolom tidak didukung
 */
async function updateField(tableName, id, field, content, userId = 0) {
  const config = resolveTable(tableName);
  if (!config) return null;

  const column = resolveField(tableName, field);
  if (!column) return null;

  const assignments = [`${quote(column)} = ?`];
  const params = [content];

  if (config.touchUpdate) {
    assignments.push('`updateBy` = ?', '`updateDate` = NOW()');
    params.push(userId);
  }

  params.push(id);
  await db.query(
    `UPDATE ${quote(config.table)} SET ${assignments.join(', ')} WHERE \`id\` = ?`,
    params,
  );

  return findById(config.key, id);
}

/**
 * Update kolom `content` saja (wrapper `updateField(..., 'content', ...)`).
 *
 * @param {string} tableName - nama tabel atau alias
 * @param {number} id
 * @param {string} content - HTML yang sudah dibersihkan `cleanHtml()`
 * @param {number} [userId] - user yang menyimpan (req.user.id)
 * @returns {Promise<object|null>} record terbaru atau null bila tabel tidak didukung
 */
async function updateContent(tableName, id, content, userId = 0) {
  return updateField(tableName, id, 'content', content, userId);
}

module.exports = {
  supportedTables,
  resolveTable,
  resolveField,
  findById,
  updateField,
  updateContent,
};
