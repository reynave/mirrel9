const path = require('path');
const fs = require('fs/promises');
const crypto = require('crypto');
const asyncHandler = require('../../helper/asyncHandler');
const HttpError = require('../../helper/httpError');
const { created } = require('../../helper/response');
const clipboardModel = require('../../model/clipboard.model');
const postModel = require('../../model/post.model');
const widgetModel = require('../../model/widget.model');

/** Runtime folder for images pasted into the Quill editor (served at /upload/clipboard). */
const CLIPBOARD_DIR = path.join(__dirname, '..', '..', '..', 'public', 'upload', 'clipboard');
const CLIPBOARD_URL_PREFIX = '/upload/clipboard';

/** CMS targets supported in the `clipboard` table for editor paste uploads. */
const CLIPBOARD_TABLE_NAMES = ['post', 'widget'];
const CLIPBOARD_TABLE_FIELD = 'content';

/** CMS alias -> real table name stored in the `clipboard` row. */
const TABLE_ALIASES = {
  posts: 'post',
  widgets: 'widget',
};

/**
 * Normalize the multipart `tableName` to the real table name: the editor sends
 * the CMS alias (`posts`/`widgets`), the `clipboard` row stores `post`/`widget`.
 *
 * @param {*} value
 * @returns {string}
 */
function normalizeTableName(value) {
  const table = String(value == null ? '' : value).trim().toLowerCase();
  return TABLE_ALIASES[table] || table;
}

/** Allowed raster image signatures (first bytes of the file buffer). */
const IMAGE_SIGNATURES = [
  {
    mime: 'image/png',
    ext: 'png',
    matches: (buf) => buf.length >= 8
      && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47
      && buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a,
  },
  {
    mime: 'image/jpeg',
    ext: 'jpg',
    matches: (buf) => buf.length >= 3
      && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff,
  },
  {
    mime: 'image/gif',
    ext: 'gif',
    matches: (buf) => buf.length >= 6
      && (buf.subarray(0, 6).toString('ascii') === 'GIF87a'
        || buf.subarray(0, 6).toString('ascii') === 'GIF89a'),
  },
  {
    mime: 'image/webp',
    ext: 'webp',
    matches: (buf) => buf.length >= 12
      && buf.subarray(0, 4).toString('ascii') === 'RIFF'
      && buf.subarray(8, 12).toString('ascii') === 'WEBP',
  },
];

/**
 * Detect the real image type from the file content (never trust the client
 * mimetype/extension alone).
 *
 * @param {Buffer} buffer
 * @returns {{ mime: string, ext: string }|null}
 */
function detectImageType(buffer) {
  if (!Buffer.isBuffer(buffer) || !buffer.length) return null;
  const signature = IMAGE_SIGNATURES.find((item) => item.matches(buffer));
  return signature ? { mime: signature.mime, ext: signature.ext } : null;
}

/**
 * POST /api/v1/uploads/clipboard (role admin/editor)
 * Multipart body:
 * - `image`     : PNG, JPEG, GIF, or WebP file, max 5 MB
 * - `tableName` : `post` (alias `posts`) or `widget` (alias `widgets`)
 * - `tableField`: `content` (default `content`)
 * - `tableId`   : `post.id` / `widget.id` that owns the pasted image
 *
 * Stores the image in `public/upload/clipboard/` under a random UUID filename,
 * inserts one row into the `clipboard` table (`tableName = 'post'` or
 * `'widget'`, `tableField = 'content'`, `tableId` = record id, `fileName` =
 * stored `<uuid>.<ext>` name, `inputBy`/`updateBy` = logged in user), and
 * returns its public URL so the Quill editor can embed it in `content`
 * (relative `/upload/clipboard/...` URLs are kept by `cleanHtml()`).
 */
const clipboard = asyncHandler(async (req, res) => {
  const file = req.file;
  if (!file || !file.buffer) {
    throw new HttpError(400, "An image file is required in the 'image' field");
  }

  const tableName = normalizeTableName(req.body.tableName);
  const tableField = String(req.body.tableField || CLIPBOARD_TABLE_FIELD).trim() || CLIPBOARD_TABLE_FIELD;
  const tableId = Number(req.body.tableId);

  if (!CLIPBOARD_TABLE_NAMES.includes(tableName)) {
    throw new HttpError(422, `tableName must be one of: ${CLIPBOARD_TABLE_NAMES.join(', ')}`);
  }
  if (tableField !== CLIPBOARD_TABLE_FIELD) {
    throw new HttpError(422, `tableField must be '${CLIPBOARD_TABLE_FIELD}'`);
  }
  if (!Number.isInteger(tableId) || tableId < 1) {
    throw new HttpError(422, 'tableId must be an integer of at least 1');
  }

  const isWidget = tableName === 'widget';
  const owner = isWidget ? await widgetModel.findById(tableId) : await postModel.findById(tableId);
  if (!owner) {
    throw new HttpError(422, `${isWidget ? 'Widget' : 'Post'} (tableId) not found`);
  }

  const image = detectImageType(file.buffer);
  if (!image) {
    throw new HttpError(400, 'File must be a valid PNG, JPEG, GIF, or WebP image');
  }

  const filename = `${crypto.randomUUID()}.${image.ext}`;
  const filePath = path.join(CLIPBOARD_DIR, filename);
  await fs.mkdir(CLIPBOARD_DIR, { recursive: true });
  await fs.writeFile(filePath, file.buffer);

  const userId = req.user ? req.user.id : 0;
  let record;
  try {
    record = await clipboardModel.create({
      tableName,
      tableField,
      tableId,
      fileName: filename,
      inputBy: userId,
      updateBy: userId,
    });
  } catch (error) {
    // Keep folder and database in sync: drop the file when the row fails.
    await fs.unlink(filePath).catch(() => {});
    throw error;
  }

  return created(res, {
    id: record.id,
    url: `${CLIPBOARD_URL_PREFIX}/${filename}`,
    filename,
    mime: image.mime,
    size: file.buffer.length,
  }, 'Image uploaded successfully');
});

module.exports = { clipboard };
