const db = require('./db');

/**
 * Model untuk tabel `widget` (konten widget yang bisa global atau menempel
 * pada satu halaman lewat `pagesId`).
 * Kolom mengikuti `mirrel9_db.sql` / `database/schema.sql`. Nama kolom memakai
 * camelCase sehingga selalu dibungkus backtick di SQL.
 *
 * Relasi opsional: `widget`.`pagesId` -> `pages`.`id` (NULL = widget global).
 * Setiap SELECT ikut membawa `pageSlug` (dari `pages`.`slug`) supaya view bisa
 * membangun URL halaman induk.
 */

const COLUMNS = [
  'id', 'pagesId', 'category', 'title',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'img', 'href',
  'content', 'publishedDate', 'sorting', 'status',
  'inputDate', 'updateDate', 'inputBy', 'updateBy',
];

/** camelCase column names must be wrapped in backticks in MySQL. */
const quote = (column) => `\`${column}\``;

const SELECT_FIELDS = COLUMNS.map((column) => `w.${quote(column)}`).join(',\n  ');

/** SELECT + slug halaman induk (NULL bila widget global). */
const SELECT_FIELDS_WITH_PAGE = `${SELECT_FIELDS},\n  pg.\`slug\` AS pageSlug`;

/** JOIN halaman induk; LEFT JOIN supaya widget tanpa halaman tetap terbaca. */
const FROM_WITH_PAGE = '`widget` w LEFT JOIN `pages` pg ON pg.`id` = w.`pagesId`';

const INSERT_FIELDS = [
  'pagesId', 'category', 'title',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'img', 'href',
  'content', 'publishedDate', 'sorting', 'status',
  'inputBy', 'updateBy',
];

const UPDATE_ALLOWED_FIELDS = [...INSERT_FIELDS, 'updateDate'];

/**
 * Daftar widget dengan filter, pencarian, dan pagination.
 * Urutan: `sorting` ASC, lalu `id` ASC.
 *
 * @param {{
 *   limit?: number, offset?: number,
 *   status?: number|null, pagesId?: number|null,
 *   category?: string, search?: string
 * }} options
 * @returns {Promise<{ rows: Array<object>, total: number }>}
 */
async function findAll({
  limit = 10,
  offset = 0,
  status = null,
  pagesId = null,
  category = '',
  search = '',
} = {}) {
  const conditions = [];
  const params = [];

  if (status !== null && status !== undefined) {
    conditions.push('w.`status` = ?');
    params.push(status);
  }

  if (pagesId !== null && pagesId !== undefined) {
    conditions.push('w.`pagesId` = ?');
    params.push(pagesId);
  }

  if (category) {
    conditions.push('w.`category` = ?');
    params.push(category);
  }

  if (search) {
    conditions.push('(w.`title` LIKE ? OR w.`category` LIKE ?)');
    params.push(`%${search}%`, `%${search}%`);
  }

  const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

  const countRows = await db.query(
    `SELECT COUNT(*) AS total FROM \`widget\` w ${whereClause}`,
    params,
  );

  const rows = await db.query(
    `SELECT ${SELECT_FIELDS_WITH_PAGE}
       FROM ${FROM_WITH_PAGE}
       ${whereClause}
      ORDER BY w.\`sorting\` ASC, w.\`id\` ASC
      LIMIT ? OFFSET ?`,
    [...params, limit, offset],
  );

  return { rows, total: Number(countRows[0] ? countRows[0].total : 0) };
}

/**
 * Widget aktif untuk satu category (dipakai `context.widgets(category)`).
 * Bila `category` kosong, semua widget aktif dikembalikan. Bila `pagesId`
 * dikirim, widget global (`pagesId IS NULL`) ikut disertakan.
 *
 * @param {string} [category]
 * @param {{ status?: number|null, pagesId?: number|null }} [options]
 * @returns {Promise<Array<object>>}
 */
async function findByCategory(category = '', { status = 1, pagesId = null } = {}) {
  const key = String(category == null ? '' : category).trim();
  const conditions = [];
  const params = [];

  if (key) {
    conditions.push('w.`category` = ?');
    params.push(key);
  }

  if (status !== null && status !== undefined) {
    conditions.push('w.`status` = ?');
    params.push(status);
  }

  if (pagesId !== null && pagesId !== undefined) {
    conditions.push('(w.`pagesId` IS NULL OR w.`pagesId` = ?)');
    params.push(pagesId);
  }

  const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

  return db.query(
    `SELECT ${SELECT_FIELDS_WITH_PAGE}
       FROM ${FROM_WITH_PAGE}
       ${whereClause}
      ORDER BY w.\`sorting\` ASC, w.\`id\` ASC`,
    params,
  );
}

/**
 * @param {number} id
 * @returns {Promise<object|null>}
 */
async function findById(id) {
  const rows = await db.query(
    `SELECT ${SELECT_FIELDS_WITH_PAGE}
       FROM ${FROM_WITH_PAGE}
      WHERE w.\`id\` = ?
      LIMIT 1`,
    [id],
  );
  return rows[0] || null;
}

/**
 * @param {{ pagesId?: number|null, category?: string, title: string,
 *   h1?: string, h2?: string, h3?: string, h4?: string, h5?: string, h6?: string,
 *   img?: string, href?: string, content?: string, publishedDate?: Date|string,
 *   sorting?: number, status?: number, inputBy?: number, updateBy?: number }} data
 * @returns {Promise<object>}
 */
async function create(data) {
  const columns = INSERT_FIELDS.map(quote).join(', ');
  const placeholders = INSERT_FIELDS.map(() => '?').join(', ');
  // `h6` is NOT NULL without a DB default (like the other heading columns),
  // so an omitted value falls back to an empty string.
  const params = INSERT_FIELDS.map((field) => {
    if (data[field] !== undefined) return data[field];
    return field === 'h6' ? '' : null;
  });

  const result = await db.query(
    `INSERT INTO \`widget\` (${columns}) VALUES (${placeholders})`,
    params,
  );

  return findById(result.insertId);
}

/**
 * Insert widget default hanya bila `category` untuk `pagesId` tersebut belum
 * ada. Dipakai helper `context.widgets(category)` saat category belum punya
 * widget. Kolom yang punya default DB (`publishedDate`, `inputDate`,
 * `updateDate`) sengaja tidak diisi agar memakai CURRENT_TIMESTAMP.
 *
 * @param {{ pagesId?: number|null, category: string, title?: string, h1?: string,
 *   content?: string, sorting?: number, status?: number,
 *   inputBy?: number, updateBy?: number }} data
 * @returns {Promise<boolean>} true jika baris baru dibuat
 */
async function createIfMissing({
  pagesId = null,
  category,
  title = '',
  h1 = title,
  content = '',
  sorting = 999,
  status = 1,
  inputBy = 1,
  updateBy = 1,
} = {}) {
  const key = String(category == null ? '' : category).trim();
  if (!key) return false;

  const safePagesId = pagesId === undefined ? null : pagesId;
  const result = await db.query(
    `INSERT INTO \`widget\` (\`pagesId\`, \`category\`, \`title\`,
       \`h1\`, \`h2\`, \`h3\`, \`h4\`, \`h5\`, \`h6\`, \`img\`, \`href\`, \`content\`,
       \`sorting\`, \`status\`, \`inputBy\`, \`updateBy\`)
     SELECT ?, ?, ?, ?, '', '', '', '', '', '', '', ?, ?, ?, ?, ?
       FROM DUAL
      WHERE NOT EXISTS (
        SELECT 1 FROM \`widget\` WHERE \`category\` = ? AND \`pagesId\` <=> ?
      )`,
    [
      safePagesId,
      key,
      title == null ? '' : String(title),
      h1 == null ? '' : String(h1),
      content == null ? '' : String(content),
      sorting,
      status,
      inputBy,
      updateBy,
      key,
      safePagesId,
    ],
  );

  return result.affectedRows > 0;
}

/**
 * Update parsial: hanya kolom yang dikirim yang diubah.
 *
 * @param {number} id
 * @param {object} data
 * @returns {Promise<object|null>}
 */
async function update(id, data) {
  const assignments = [];
  const params = [];

  Object.keys(data).forEach((key) => {
    if (UPDATE_ALLOWED_FIELDS.includes(key)) {
      assignments.push(`${quote(key)} = ?`);
      params.push(data[key]);
    }
  });

  if (!assignments.length) return findById(id);

  params.push(id);
  await db.query(`UPDATE \`widget\` SET ${assignments.join(', ')} WHERE \`id\` = ?`, params);

  return findById(id);
}

/**
 * Simpan urutan widget (`sorting`) untuk satu `category` sekaligus.
 * Semua baris yang diubah dibatasi oleh `category` (WHERE `category` = ?)
 * dan hanya id yang dikirim yang ikut di-update. Satu query CASE dipakai agar
 * urutan tersimpan atomik tanpa transaksi multi-query.
 *
 * @param {string} category
 * @param {Array<{ id: number, sorting: number }>} items
 * @param {number} [updateBy=1]
 * @returns {Promise<number>} jumlah baris yang berubah
 */
async function updateSortingByCategory(category, items, updateBy = 1) {
  const key = String(category == null ? '' : category).trim();
  if (!key || !Array.isArray(items) || !items.length) return 0;

  const cases = [];
  const caseParams = [];
  const idParams = [];

  items.forEach((item) => {
    cases.push('WHEN ? THEN ?');
    caseParams.push(item.id, item.sorting);
    idParams.push(item.id);
  });

  const idPlaceholders = idParams.map(() => '?').join(', ');
  const result = await db.query(
    `UPDATE \`widget\`
        SET \`sorting\` = CASE \`id\` ${cases.join(' ')} ELSE \`sorting\` END,
            \`updateBy\` = ?,
            \`updateDate\` = NOW()
      WHERE \`category\` = ?
        AND \`id\` IN (${idPlaceholders})`,
    [...caseParams, updateBy, key, ...idParams],
  );

  return result.affectedRows;
}

/**
 * @param {number} id
 * @returns {Promise<boolean>} true jika ada baris yang terhapus
 */
async function remove(id) {
  const result = await db.query('DELETE FROM `widget` WHERE `id` = ?', [id]);
  return result.affectedRows > 0;
}

module.exports = {
  findAll,
  findByCategory,
  findById,
  create,
  createIfMissing,
  update,
  updateSortingByCategory,
  remove,
};