const db = require('./db');

/**
 * Model for the `clipboard` table: one row for every image pasted into the
 * Quill editor (`POST /api/v1/uploads/clipboard`). The row points at the CMS
 * column that owns the pasted image through `tableName` + `tableField` +
 * `tableId` (for the post editor: `post` / `content` / `post.id`) and stores
 * the stored clipboard image name (e.g. `<uuid>.png`) in `fileName`.
 *
 * Columns with a DB default (`publishedDate`, `presence`, `inputDate`,
 * `updateDate`) are not sent on INSERT so MySQL fills CURRENT_TIMESTAMP / 1.
 */

const COLUMNS = [
  'id', 'publishedDate', 'tableName', 'tableField', 'tableId', 'fileName',
  'presence', 'inputDate', 'inputBy', 'updateDate', 'updateBy',
];

/** camelCase columns must be wrapped in backticks in MySQL. */
const quote = (column) => `\`${column}\``;

const SELECT_FIELDS = COLUMNS.map(quote).join(', ');

/**
 * @param {number} id
 * @returns {Promise<object|null>}
 */
async function findById(id) {
  const rows = await db.query(
    `SELECT ${SELECT_FIELDS} FROM \`clipboard\` WHERE \`id\` = ? LIMIT 1`,
    [id],
  );
  return rows[0] || null;
}

/**
 * Insert one clipboard row for a pasted editor image.
 *
 * @param {{ tableName: string, tableField?: string, tableId: number,
 *   fileName?: string, inputBy?: number, updateBy?: number }} data
 * @returns {Promise<object>} the stored row (with DB defaults applied)
 */
async function create({
  tableName,
  tableField = 'content',
  tableId,
  fileName = '',
  inputBy = 0,
  updateBy,
}) {
  const result = await db.query(
    `INSERT INTO \`clipboard\`
       (\`tableName\`, \`tableField\`, \`tableId\`, \`fileName\`, \`inputBy\`, \`updateBy\`)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [
      String(tableName == null ? '' : tableName),
      String(tableField == null ? 'content' : tableField),
      tableId,
      String(fileName == null ? '' : fileName),
      inputBy,
      updateBy === undefined ? inputBy : updateBy,
    ],
  );

  return findById(result.insertId);
}

/**
 * Remove the `clipboard` rows that point at the given stored file names
 * (`fileName` column). Used by the file manager when files are deleted from
 * `public/upload/clipboard`, so the table never references a missing file.
 *
 * @param {string[]} fileNames - stored names, e.g. `['<uuid>.png']`
 * @returns {Promise<number>} number of removed rows
 */
async function removeByFileNames(fileNames) {
  const names = (Array.isArray(fileNames) ? fileNames : []).filter(
    (name) => typeof name === 'string' && name.length > 0,
  );
  if (!names.length) return 0;

  // Placeholders are generated from the array length only; the names stay bound values.
  const placeholders = names.map(() => '?').join(', ');
  const result = await db.query(
    `DELETE FROM \`clipboard\` WHERE \`fileName\` IN (${placeholders})`,
    names,
  );

  return result.affectedRows || 0;
}

module.exports = { findById, create, removeByFileNames };
