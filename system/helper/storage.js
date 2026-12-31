const path = require('path');

/**
 * Pure helpers for the CMS file manager (`/api/v1/files`): path syntax rules,
 * public URL building, and display formatting. There is no filesystem access
 * here; the I/O lives in `system/controller/api/file.controller.js`.
 */

/** Absolute storage root of the file manager: `server/public/upload`. */
const UPLOAD_ROOT = path.join(__dirname, '..', '..', 'public', 'upload');

/** Public URL prefix of `UPLOAD_ROOT` (served by `express.static` in server.js). */
const UPLOAD_URL_PREFIX = '/upload';

/** Longest accepted folder/file name. */
const MAX_NAME_LENGTH = 100;

/** Deepest accepted folder nesting (`images/2026/12/31` = 4 levels). */
const MAX_FOLDER_DEPTH = 5;

/** Characters that are forbidden in a name on Windows and awkward in URLs. */
const FORBIDDEN_CHARS = /[\\/:*?"<>|]/;

/** Control characters (`\0`, `\n`, ...) are never part of a stored name. */
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

/**
 * Trim a `folder` value. An empty value means the storage root (`''`); a
 * leading/trailing slash is rejected by `folderProblem()` (empty segment).
 *
 * @param {*} value
 * @returns {string}
 */
function normalizeFolderPath(value) {
  return String(value == null ? '' : value).trim();
}

/**
 * Trim a `name` value (folder or file name).
 *
 * @param {*} value
 * @returns {string}
 */
function trimName(value) {
  return String(value == null ? '' : value).trim();
}

/**
 * Validation message for one path segment / name, or `null` when it is valid.
 *
 * @param {string} segment
 * @returns {string|null}
 */
function segmentProblem(segment) {
  if (!segment) return 'The path cannot contain an empty segment';
  if (segment === '.' || segment === '..') return 'The path cannot contain "." or ".."';
  if (CONTROL_CHARS.test(segment)) return 'The name contains invalid characters';
  if (FORBIDDEN_CHARS.test(segment)) return 'The name cannot contain \\ / : * ? " < > |';
  if (segment.length > MAX_NAME_LENGTH) {
    return `The name must not be longer than ${MAX_NAME_LENGTH} characters`;
  }
  if (segment !== segment.trim()) return 'The name cannot start or end with a space';
  if (segment.startsWith('.') || segment.endsWith('.')) return 'The name cannot start or end with a dot';

  return null;
}

/**
 * Validation message for a `folder` value (relative to the storage root,
 * POSIX style, `''` = root), or `null` when it is valid.
 *
 * @param {*} value
 * @returns {string|null}
 */
function folderProblem(value) {
  const folder = normalizeFolderPath(value);
  if (!folder) return null;

  const segments = folder.split('/');
  if (segments.length > MAX_FOLDER_DEPTH) {
    return `Folders cannot be nested deeper than ${MAX_FOLDER_DEPTH} levels`;
  }

  for (const segment of segments) {
    const problem = segmentProblem(segment);
    if (problem) return problem;
  }

  return null;
}

/**
 * Validation message for a file/folder `name` (a single segment, no path), or
 * `null` when it is valid.
 *
 * @param {*} value
 * @returns {string|null}
 */
function nameProblem(value) {
  const name = trimName(value);
  if (!name) return 'The name is required';

  return segmentProblem(name);
}

/**
 * Public URL of a stored file (`images/banner.jpg` -> `/upload/images/banner.jpg`).
 *
 * @param {string} relativePath - path relative to the storage root
 * @returns {string}
 */
function publicUrl(relativePath) {
  const segments = String(relativePath || '')
    .split('/')
    .filter(Boolean)
    .map((segment) => encodeURIComponent(segment));

  return `${UPLOAD_URL_PREFIX}/${segments.join('/')}`;
}

/**
 * Format a Date / timestamp as MySQL datetime (`YYYY-MM-DD HH:mm:ss`, server
 * local time) so the Angular `formatDateTime()` helper handles it unchanged.
 *
 * @param {Date|string|number} value
 * @returns {string}
 */
function formatDateTime(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';

  const pad = (part) => String(part).padStart(2, '0');
  const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  const time = `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;

  return `${day} ${time}`;
}

module.exports = {
  UPLOAD_ROOT,
  UPLOAD_URL_PREFIX,
  MAX_NAME_LENGTH,
  MAX_FOLDER_DEPTH,
  normalizeFolderPath,
  trimName,
  folderProblem,
  nameProblem,
  publicUrl,
  formatDateTime,
};
