const path = require('path');
const fs = require('fs/promises');
const asyncHandler = require('../../helper/asyncHandler');
const HttpError = require('../../helper/httpError');
const { success, created } = require('../../helper/response');
const clipboardModel = require('../../model/clipboard.model');
const {
  UPLOAD_ROOT,
  MAX_FOLDER_DEPTH,
  MAX_NAME_LENGTH,
  normalizeFolderPath,
  trimName,
  folderProblem,
  nameProblem,
  publicUrl,
  formatDateTime,
} = require('../../helper/storage');
const {
  ALLOWED_EXTENSIONS,
  splitExtension,
  isAllowedExtension,
  mimeForExtension,
  detectFileType,
} = require('../../helper/file-signature');

/**
 * CMS file manager on `server/public/upload` (`/api/v1/files`).
 *
 * The filesystem is the source of truth: folder/file lists are read directly
 * from `public/upload`, uploads are written there, and rename/delete operate on
 * the real files (the static middleware of server.js serves them at `/upload/...`).
 *
 * Every path coming from the client passes `folderProblem()` / `nameProblem()`
 * (syntax rules from `system/helper/storage.js`), then `path.resolve()` and a
 * containment check inside the storage root, and symlinks are refused.
 */

/** Absolute storage root (resolved once so the containment checks are stable). */
const ROOT = path.resolve(UPLOAD_ROOT);

/** Local copy of `MAX_NAME_LENGTH` used when a collision suffix must fit. */
const COLLISION_ROOM = 4;

/**
 * Build an absolute path below a folder and refuse anything outside the root.
 *
 * @param {string} folderAbsolute - validated absolute folder path (or the root)
 * @param {string} name - validated single segment (file/folder name)
 * @returns {string}
 */
function childPath(folderAbsolute, name) {
  const target = path.resolve(folderAbsolute, name);
  const inside = target === ROOT || target.startsWith(ROOT + path.sep);

  if (!inside || path.dirname(target) !== folderAbsolute) {
    throw new HttpError(422, 'The submitted path is not allowed');
  }

  return target;
}

/**
 * Validate `folder` and return its absolute path. Missing folders and paths
 * that are not folders (or are symlinks) are answered `404`.
 *
 * @param {*} folderValue - relative folder path from the query/body, `''` = root
 * @returns {Promise<{ folder: string, absolute: string }>}
 */
async function resolveFolder(folderValue) {
  const problem = folderProblem(folderValue);
  if (problem) throw new HttpError(422, problem);

  const folder = normalizeFolderPath(folderValue);
  const segments = folder ? folder.split('/') : [];

  // Walk the segments so an intermediate symlink cannot escape the storage root.
  let absolute = ROOT;
  for (const segment of segments) {
    absolute = childPath(absolute, segment);
    const stats = await fs.lstat(absolute).catch(() => null);
    if (!stats || stats.isSymbolicLink() || !stats.isDirectory()) {
      throw new HttpError(404, `Folder "${folder}" not found`);
    }
  }

  return { folder, absolute };
}

/**
 * Resolve one stored file inside a validated folder. A missing file is
 * answered `404`.
 *
 * @param {string} folder - normalized relative folder path
 * @param {string} absolute - absolute folder path
 * @param {*} nameValue - file name from the request
 * @returns {Promise<{ name: string, target: string, stats: import('fs').Stats }>}
 */
async function resolveFile(folder, absolute, nameValue) {
  const problem = nameProblem(nameValue);
  if (problem) throw new HttpError(422, problem);

  const name = trimName(nameValue);
  const target = childPath(absolute, name);
  const stats = await fs.lstat(target).catch(() => null);

  if (!stats || stats.isSymbolicLink() || !stats.isFile()) {
    throw new HttpError(404, `File "${folder ? `${folder}/` : ''}${name}" not found`);
  }

  return { name, target, stats };
}

/**
 * API representation of one stored file.
 *
 * @param {string} folder - normalized relative folder path (`''` = root)
 * @param {string} name - file name
 * @param {import('fs').Stats} stats
 * @returns {{ name: string, path: string, folder: string, extension: string,
 *   mime: string|null, size: number, modified: string, url: string }}
 */
function toFileEntry(folder, name, stats) {
  const relative = folder ? `${folder}/${name}` : name;
  const { extension } = splitExtension(name);

  return {
    name,
    path: relative,
    folder,
    extension,
    mime: mimeForExtension(extension),
    size: stats.size,
    modified: formatDateTime(stats.mtime),
    url: publicUrl(relative),
  };
}

/**
 * @param {string} target - absolute path
 * @returns {Promise<boolean>} true when something already exists at that path
 */
async function pathExists(target) {
  const stats = await fs.lstat(target).catch(() => null);
  return Boolean(stats);
}

/**
 * Pick a free file name inside a folder: `banner.jpg`, `banner-2.jpg`, ...
 * (case-insensitive so Windows and Linux behave the same).
 *
 * @param {string} absolute - absolute folder path
 * @param {string} base - file name without extension
 * @param {string} extension - lowercase extension
 * @param {Set<string>} reserved - lowercase names already claimed in this request
 * @returns {Promise<string>}
 */
async function uniqueName(absolute, base, extension, reserved) {
  let candidate = `${base}.${extension}`;
  let counter = 1;

  while (reserved.has(candidate.toLowerCase()) || (await pathExists(childPath(absolute, candidate)))) {
    counter += 1;
    candidate = `${base}-${counter}.${extension}`;
  }

  return candidate;
}

/**
 * Collect every folder below `absolute` (recursively, dot folders and symlinks
 * skipped).
 *
 * @param {string} absolute - absolute folder path
 * @param {string} relative - folder path relative to the storage root (`''` = root)
 * @param {Array<{ name: string, path: string }>} output
 * @returns {Promise<void>}
 */
async function collectFolders(absolute, relative, output) {
  const entries = await fs.readdir(absolute);
  const names = entries.filter((name) => !name.startsWith('.')).sort((a, b) => a.localeCompare(b));

  for (const name of names) {
    const childAbsolute = path.join(absolute, name);
    const stats = await fs.lstat(childAbsolute).catch(() => null);
    if (!stats || stats.isSymbolicLink() || !stats.isDirectory()) continue;

    const childRelative = relative ? `${relative}/${name}` : name;
    output.push({ name, path: childRelative });
    await collectFolders(childAbsolute, childRelative, output);
  }
}

/**
 * GET /api/v1/files/folders (role admin/editor)
 * Every folder under `public/upload` (the root itself is not listed), sorted by path.
 */
const folders = asyncHandler(async (req, res) => {
  const list = [];
  await collectFolders(ROOT, '', list);
  list.sort((a, b) => a.path.localeCompare(b.path));

  return success(res, list, 'Folder list');
});

/**
 * GET /api/v1/files?folder=images (role admin/editor)
 * Files of one folder (sub-folders belong to `GET /files/folders`). Dot files
 * and symlinks are skipped; the list is sorted by name (case-insensitive).
 *
 * Query: folder (optional, `''`/omitted = storage root)
 */
const list = asyncHandler(async (req, res) => {
  const { folder, absolute } = await resolveFolder(req.query.folder);

  const entries = await fs.readdir(absolute);
  const files = [];

  for (const name of entries) {
    if (name.startsWith('.')) continue;

    const stats = await fs.lstat(path.join(absolute, name)).catch(() => null);
    if (!stats || stats.isSymbolicLink() || !stats.isFile()) continue;

    files.push(toFileEntry(folder, name, stats));
  }

  files.sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));

  return success(res, files, 'File list', { folder, total: files.length });
});

/**
 * POST /api/v1/files (role admin/editor)
 * Multipart body: `files` (1..10 files, max 10 MB each, jpg/jpeg/png/pdf/docx/xlsx,
 * magic bytes verified) + optional text part `folder` (existing folder, `''` = root).
 *
 * Every file is verified before anything is written; when a write fails, the
 * files already written in the same request are removed again.
 */
const upload = asyncHandler(async (req, res) => {
  const uploads = Array.isArray(req.files) ? req.files : [];
  if (!uploads.length) {
    throw new HttpError(400, "A file is required in the 'files' field");
  }

  const { folder, absolute } = await resolveFolder(req.body.folder);

  const planned = uploads.map((file) => {
    const clientName = path.basename(String(file.originalname || ''));
    const { base, extension } = splitExtension(clientName);

    if (!isAllowedExtension(extension)) {
      throw new HttpError(
        422,
        `"${clientName}" is not an allowed type (${ALLOWED_EXTENSIONS.join(', ').toUpperCase()})`,
      );
    }

    const detected = detectFileType(file.buffer, extension);
    if (!detected) {
      throw new HttpError(400, `"${clientName}" content does not match its .${extension} extension`);
    }

    const maxBase = Math.max(1, MAX_NAME_LENGTH - extension.length - COLLISION_ROOM);
    return { buffer: file.buffer, base: base.slice(0, maxBase), extension, mime: detected.mime };
  });

  const written = [];
  try {
    const reserved = new Set();
    for (const item of planned) {
      const name = await uniqueName(absolute, item.base, item.extension, reserved);
      const target = childPath(absolute, name);
      await fs.writeFile(target, item.buffer);
      reserved.add(name.toLowerCase());

      const stats = await fs.stat(target);
      written.push({ target, entry: toFileEntry(folder, name, stats) });
    }
  } catch (error) {
    // Keep disk in sync with the response: drop what this request already wrote.
    await Promise.all(written.map((item) => fs.unlink(item.target).catch(() => {})));
    throw error;
  }

  const entries = written.map((item) => item.entry);

  return created(res, entries, `${entries.length} file(s) uploaded successfully`);
});

/**
 * POST /api/v1/files/folders (role admin/editor)
 * Body: { folder?, name } - create one folder inside the open folder.
 */
const createFolder = asyncHandler(async (req, res) => {
  const { folder, absolute } = await resolveFolder(req.body.folder);

  const problem = nameProblem(req.body.name);
  if (problem) throw new HttpError(422, problem);

  const name = trimName(req.body.name);
  const depth = (folder ? folder.split('/').length : 0) + 1;
  if (depth > MAX_FOLDER_DEPTH) {
    throw new HttpError(422, `Folders cannot be nested deeper than ${MAX_FOLDER_DEPTH} levels`);
  }

  const target = childPath(absolute, name);
  try {
    await fs.mkdir(target);
  } catch (error) {
    if (error.code === 'EEXIST') {
      throw new HttpError(409, `Folder "${name}" already exists`);
    }
    throw error;
  }

  const relative = folder ? `${folder}/${name}` : name;

  return created(res, { name, path: relative }, 'Folder created successfully');
});

/**
 * PUT /api/v1/files (role admin/editor)
 * Body: { folder?, name, newName } - rename one file inside its folder. The new
 * name must keep an allowed extension; an existing target is `409`.
 */
const rename = asyncHandler(async (req, res) => {
  const { folder, absolute } = await resolveFolder(req.body.folder);
  const { name, target } = await resolveFile(folder, absolute, req.body.name);

  const problem = nameProblem(req.body.newName);
  if (problem) throw new HttpError(422, problem);

  const newName = trimName(req.body.newName);
  if (newName === name) {
    throw new HttpError(400, 'The new name is the same as the current name');
  }

  const { extension } = splitExtension(newName);
  if (!isAllowedExtension(extension)) {
    throw new HttpError(
      422,
      `The file extension must be one of: ${ALLOWED_EXTENSIONS.join(', ')}`,
    );
  }

  const next = childPath(absolute, newName);
  // A case-only rename ("banner.jpg" -> "Banner.jpg") is allowed even though the
  // case-insensitive filesystem reports the file itself as existing.
  const caseOnly = newName.toLowerCase() === name.toLowerCase();
  if (!caseOnly && (await pathExists(next))) {
    throw new HttpError(409, `"${newName}" already exists in this folder`);
  }

  await fs.rename(target, next);

  const stats = await fs.stat(next);

  return success(res, toFileEntry(folder, newName, stats), 'File renamed successfully');
});

/**
 * DELETE /api/v1/files (role admin/editor)
 * Body: { folder?, names: string[] } - hard delete 1..50 files. Names that are
 * already gone are reported in `missing`; `404` when nothing could be deleted.
 * Deleting from the `clipboard` folder also removes the matching `clipboard` rows.
 */
const remove = asyncHandler(async (req, res) => {
  const { folder, absolute } = await resolveFolder(req.body.folder);
  const names = Array.isArray(req.body.names) ? req.body.names : [];

  const deleted = [];
  const missing = [];

  for (const rawName of names) {
    const problem = nameProblem(rawName);
    if (problem) throw new HttpError(422, problem);

    const name = trimName(rawName);
    const target = childPath(absolute, name);
    const stats = await fs.lstat(target).catch(() => null);

    if (!stats || stats.isSymbolicLink() || !stats.isFile()) {
      missing.push(name);
      continue;
    }

    await fs.unlink(target);
    deleted.push(name);
  }

  if (!deleted.length) {
    throw new HttpError(404, 'No matching files found in this folder');
  }

  // Pasted editor images are tracked in the `clipboard` table: drop those rows
  // so the table never points at a file that no longer exists.
  if (folder.toLowerCase() === 'clipboard') {
    await clipboardModel.removeByFileNames(deleted);
  }

  return success(res, { deleted, missing }, `${deleted.length} file(s) deleted successfully`);
});

module.exports = { folders, list, upload, createFolder, rename, remove };
