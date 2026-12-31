/**
 * Allowed file types for the CMS file manager (`/api/v1/files`) plus their
 * magic-byte signatures and MIME types.
 *
 * The extension decides which signature family is expected; the file content
 * is always verified from its first bytes (the client mimetype/extension alone
 * is never trusted), like `upload.controller.js` does for clipboard images.
 */

/** Extensions the file manager accepts (same list as the Angular Upload modal). */
const ALLOWED_EXTENSIONS = ['jpg', 'jpeg', 'png', 'pdf', 'docx', 'xlsx'];

/** Extension -> MIME type reported in the API response. */
const MIME_BY_EXTENSION = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};

/** Signature families: which extensions each byte pattern is valid for. */
const SIGNATURES = [
  {
    extensions: ['jpg', 'jpeg'],
    matches: (buffer) =>
      buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff,
  },
  {
    extensions: ['png'],
    matches: (buffer) =>
      buffer.length >= 8 &&
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47 &&
      buffer[4] === 0x0d &&
      buffer[5] === 0x0a &&
      buffer[6] === 0x1a &&
      buffer[7] === 0x0a,
  },
  {
    extensions: ['pdf'],
    matches: (buffer) =>
      buffer.length >= 5 && buffer.subarray(0, 5).toString('ascii') === '%PDF-',
  },
  {
    // OOXML (docx/xlsx) is a ZIP container; the extension decides between them.
    extensions: ['docx', 'xlsx'],
    matches: (buffer) =>
      buffer.length >= 4 &&
      buffer[0] === 0x50 &&
      buffer[1] === 0x4b &&
      buffer[2] === 0x03 &&
      buffer[3] === 0x04,
  },
];

/**
 * Split a file name into its base name and lowercase extension.
 *
 * @param {*} name - e.g. `banner.JPG`
 * @returns {{ base: string, extension: string }} `banner.JPG` -> `{ base: 'banner', extension: 'jpg' }`
 */
function splitExtension(name) {
  const value = String(name == null ? '' : name).trim();
  const dot = value.lastIndexOf('.');
  if (dot <= 0 || dot === value.length - 1) return { base: value, extension: '' };

  return { base: value.slice(0, dot), extension: value.slice(dot + 1).toLowerCase() };
}

/**
 * @param {*} extension
 * @returns {boolean} true when the extension may be stored by the file manager
 */
function isAllowedExtension(extension) {
  return ALLOWED_EXTENSIONS.includes(String(extension || '').toLowerCase());
}

/**
 * @param {*} extension
 * @returns {string|null} MIME type for an allowed extension, `null` otherwise
 */
function mimeForExtension(extension) {
  return MIME_BY_EXTENSION[String(extension || '').toLowerCase()] || null;
}

/**
 * Verify a buffer against the signature family of its extension.
 *
 * @param {Buffer} buffer - uploaded file content (never trust the client type)
 * @param {*} extension - lowercase extension of the file name
 * @returns {{ extension: string, mime: string }|null} `null` when the content does not match
 */
function detectFileType(buffer, extension) {
  if (!Buffer.isBuffer(buffer) || !buffer.length) return null;

  const ext = String(extension || '').toLowerCase();
  if (!isAllowedExtension(ext)) return null;

  const signature = SIGNATURES.find(
    (item) => item.extensions.includes(ext) && item.matches(buffer),
  );

  return signature ? { extension: ext, mime: MIME_BY_EXTENSION[ext] } : null;
}

module.exports = {
  ALLOWED_EXTENSIONS,
  MIME_BY_EXTENSION,
  splitExtension,
  isAllowedExtension,
  mimeForExtension,
  detectFileType,
};
