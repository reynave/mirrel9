const asyncHandler = require('../../helper/asyncHandler');
const HttpError = require('../../helper/httpError');
const pageModel = require('../../model/page.model');
const postModel = require('../../model/post.model');
const widgetModel = require('../../model/widget.model');
const { cleanText } = require('../../helper/sanitize');
const { slugify } = require('../../helper/slug');
const { getPagination, buildMeta } = require('../../helper/pagination');
const { success, created } = require('../../helper/response');

const TEXT_MAX = 250;
const SORTING_MAX = 32767;
const MAX_TREE_DEPTH = 25;
const URL_FALLBACK = 'halaman';
const SLUG_FALLBACK = 'halaman';

/** Every editable column except the lock flag itself. */
const CONTENT_FIELDS = [
  'name', 'slug', 'url', 'pagesId', 'landingPage', 'status', 'presence',
  'hrefTargetBlank', 'post', 'sorting', 'themes',
  'metadataDescription', 'metadataKeywords', 'metadataImage', 'href',
];

/**
 * Normalize a 0/1 flag. Accepts numbers, numeric strings, and booleans because
 * the API may be called from forms (strings) as well as JSON (numbers).
 *
 * @param {*} value
 * @param {string} field - field name used in the error message
 * @param {number} fallback - value used when the field is not sent
 * @returns {number} 0 or 1
 */
function normalizeFlag(value, field, fallback) {
  if (value === undefined || value === null || value === '') return fallback;
  if (value === 1 || value === '1' || value === true || value === 'true') return 1;
  if (value === 0 || value === '0' || value === false || value === 'false') return 0;

  throw new HttpError(422, `${field} harus 0 atau 1`);
}

/**
 * Normalize the three-state page status: 0 = Disable, 1 = Visible, 2 = Unlisted.
 * Kept separate from normalizeFlag because `pages.status` is not a boolean flag.
 *
 * @param {*} value
 * @param {string} field - field name used in the error message
 * @param {number|null} fallback - value used when the field is not sent
 * @returns {number|null} 0, 1, or 2
 */
function normalizeStatus(value, field, fallback) {
  if (value === undefined || value === null || value === '') return fallback;

  const parsed = Number(value);
  if (parsed === 0 || parsed === 1 || parsed === 2) return parsed;

  throw new HttpError(422, `${field} harus 0 (Disable), 1 (Visible), atau 2 (Unlisted)`);
}

/**
 * Normalize an integer field and keep it inside the allowed range.
 *
 * @param {*} value
 * @param {string} field
 * @param {{ min?: number, max?: number, fallback?: number }} options
 * @returns {number}
 */
function normalizeInteger(value, field, { min = 0, max = 2147483647, fallback = 0 } = {}) {
  if (value === undefined || value === null || value === '') return fallback;

  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    throw new HttpError(422, `${field} harus bilangan bulat antara ${min} dan ${max}`);
  }

  return parsed;
}

/**
 * Strip HTML and cut the value to the column length.
 *
 * @param {*} value
 * @param {number} max
 * @returns {string}
 */
function normalizeText(value, max = TEXT_MAX) {
  return cleanText(value).slice(0, max);
}

/**
 * Turn a raw URL into slug segments. Slashes are preserved so nested pages
 * such as "tentang/kontak" keep their hierarchy in the URL column.
 *
 * @param {*} value
 * @returns {string}
 */
function normalizeUrlValue(value) {
  return cleanText(value)
    .split('/')
    .map((segment) => slugify(segment))
    .filter(Boolean)
    .join('/');
}

/**
 * Build a URL that is not used by another page yet ("about", "about-2", ...).
 *
 * @param {*} rawUrl
 * @param {string} fallbackSource - usually the page name
 * @param {number|null} excludeId
 * @returns {Promise<string>}
 */
async function resolveUrl(rawUrl, fallbackSource, excludeId = null) {
  const base = normalizeUrlValue(rawUrl) || normalizeUrlValue(fallbackSource) || URL_FALLBACK;
  let candidate = base;
  let counter = 1;

  while (await pageModel.urlExists(candidate, excludeId)) {
    counter += 1;
    candidate = `${base}-${counter}`;
  }

  return candidate;
}

/**
 * Build a unique single-segment slug ("berita", "berita-2", ...). The slug is
 * the public URL `/<slug>` and `pages.slug` has a UNIQUE index, so it must stay
 * one segment without slashes.
 *
 * @param {*} rawSlug
 * @param {string} fallbackSource - usually the page name
 * @param {number|null} excludeId
 * @returns {Promise<string>}
 */
async function resolveSlug(rawSlug, fallbackSource, excludeId = null) {
  const base = slugify(cleanText(rawSlug))
    || slugify(cleanText(fallbackSource))
    || SLUG_FALLBACK;
  let candidate = base;
  let counter = 1;

  while (await pageModel.slugExists(candidate, excludeId)) {
    counter += 1;
    candidate = `${base}-${counter}`;
  }

  return candidate;
}

/**
 * Reject a parent that does not exist or that would create a cycle
 * (page becomes its own ancestor).
 *
 * @param {number} parentId - 0 means "root page"
 * @param {number|null} currentId
 * @returns {Promise<void>}
 */
async function assertParentValid(parentId, currentId = null) {
  if (!parentId) return;

  if (currentId && parentId === currentId) {
    throw new HttpError(422, 'Halaman tidak boleh menjadi induk untuk dirinya sendiri');
  }

  const parent = await pageModel.findById(parentId);
  if (!parent) throw new HttpError(422, 'Halaman induk (pagesId) tidak ditemukan');

  let cursor = parent;
  let depth = 0;

  while (cursor && cursor.pagesId && depth < MAX_TREE_DEPTH) {
    if (currentId && cursor.pagesId === currentId) {
      throw new HttpError(422, 'Relasi induk membentuk siklus (cycle)');
    }

    cursor = await pageModel.findById(cursor.pagesId);
    depth += 1;
  }
}

/**
 * Read an optional 0/1 filter from the query string.
 * "all", empty value, or missing value means "no filter".
 *
 * @param {*} value
 * @returns {number|null}
 */
function parseOptionalFlag(value) {
  if (value === undefined || value === null || value === '' || value === 'all') return null;
  return normalizeFlag(value, 'filter', null);
}

/**
 * Read the optional `status` filter (0, 1, 2) from the query string.
 * "all", empty value, or missing value means "no filter".
 *
 * @param {*} value
 * @returns {number|null}
 */
function parseOptionalStatus(value) {
  if (value === undefined || value === null || value === '' || value === 'all') return null;
  return normalizeStatus(value, 'filter status', null);
}

/**
 * Read the optional pagesId filter from the query string.
 *
 * @param {*} value
 * @returns {number|null}
 */
function parseOptionalParent(value) {
  if (value === undefined || value === null || value === '' || value === 'all') return null;
  return normalizeInteger(value, 'pagesId', { min: 0, fallback: 0 });
}

/**
 * Read the optional `usersGroupId` filter from the query string.
 *
 * @param {*} value
 * @returns {number|null}
 */
function parseOptionalInteger(value, field) {
  if (value === undefined || value === null || value === '' || value === 'all') return null;
  return normalizeInteger(value, field, { min: 0, fallback: 0 });
}

/**
 * Collect the columns sent in the request body. Used by PUT so a partial
 * update never overwrites fields the client did not mention.
 *
 * @param {object} body
 * @param {object} existing
 * @returns {Promise<object>}
 */
async function collectUpdates(body, existing) {
  const updates = {};

  if (body.name !== undefined) {
    updates.name = normalizeText(body.name);
  }

  if (body.url !== undefined) {
    updates.url = await resolveUrl(body.url, updates.name || existing.name, existing.id);
  }

  if (body.slug !== undefined) {
    updates.slug = await resolveSlug(body.slug, updates.name || existing.name, existing.id);
  }

  if (body.pagesId !== undefined) {
    const parentId = normalizeInteger(body.pagesId, 'pagesId', { min: 0, fallback: 0 });
    await assertParentValid(parentId, existing.id);
    updates.pagesId = parentId;
  }

  if (body.ilock !== undefined) {
    updates.ilock = normalizeFlag(body.ilock, 'ilock', existing.ilock);
  }

  if (body.landingPage !== undefined) {
    updates.landingPage = normalizeFlag(body.landingPage, 'landingPage', existing.landingPage);
  }

  if (body.status !== undefined) {
    updates.status = normalizeStatus(body.status, 'status', existing.status);
  }

  if (body.presence !== undefined) {
    updates.presence = normalizeFlag(body.presence, 'presence', existing.presence);
  }

  if (body.hrefTargetBlank !== undefined) {
    updates.hrefTargetBlank = normalizeFlag(
      body.hrefTargetBlank,
      'hrefTargetBlank',
      existing.hrefTargetBlank,
    );
  }

  if (body.post !== undefined) {
    updates.post = normalizeInteger(body.post, 'post', { min: 0, fallback: existing.post });
  }

  if (body.sorting !== undefined) {
    updates.sorting = normalizeInteger(body.sorting, 'sorting', {
      min: 0,
      max: SORTING_MAX,
      fallback: existing.sorting,
    });
  }

  ['themes', 'metadataDescription', 'metadataKeywords', 'metadataImage', 'href'].forEach((field) => {
    if (body[field] !== undefined) {
      updates[field] = normalizeText(body[field]);
    }
  });

  return updates;
}

/**
 * GET /api/v1/pages
 * Public: only visible pages (`status = 1`, `presence = 1`); Unlisted (2) and
 * Disable (0) pages stay out of the list.
 * Logged in: every page, with optional filters.
 *
 * Query: page, limit, search, status, presence, landingPage, pagesId
 */
const list = asyncHandler(async (req, res) => {
  const { page, limit, offset } = getPagination(req.query, { defaultLimit: 10, maxLimit: 100 });
  const search = cleanText(req.query.search || '');

  const status = req.user ? parseOptionalStatus(req.query.status) : 1;
  const presence = req.user ? parseOptionalFlag(req.query.presence) : 1;
  const landingPage = parseOptionalFlag(req.query.landingPage);
  const pagesId = parseOptionalParent(req.query.pagesId);

  const { rows, total } = await pageModel.findAll({
    limit,
    offset,
    status,
    presence,
    landingPage,
    pagesId,
    search,
  });

  return success(res, rows, 'Daftar halaman', buildMeta({ page, limit, total }));
});

/**
 * GET /api/v1/pages/:id
 */
const detail = asyncHandler(async (req, res) => {
  const page = await pageModel.findById(req.params.id);

  if (!page) throw new HttpError(404, 'Halaman tidak ditemukan');

  // Guests must not see disabled or hidden pages. Unlisted (status = 2) pages
  // stay reachable by direct URL, they are only kept out of the lists.
  if (!req.user && (page.status === 0 || page.presence !== 1)) {
    throw new HttpError(404, 'Halaman tidak ditemukan');
  }

  return success(res, page, 'Detail halaman');
});

/**
 * GET /api/v1/pages/:id/posts
 * Konten milik satu halaman (relasi `pages.id = post.pagesId`, 1 to many).
 * Public: only published posts (status = 1) of active & visible pages.
 * Logged in: every post of the page, with optional filters.
 *
 * Query: page, limit, search, status, usersGroupId, category
 */
const posts = asyncHandler(async (req, res) => {
  const existing = await pageModel.findById(req.params.id);

  if (!existing) throw new HttpError(404, 'Halaman tidak ditemukan');

  // Guests must not see posts of disabled or hidden pages (Unlisted is allowed).
  if (!req.user && (existing.status === 0 || existing.presence !== 1)) {
    throw new HttpError(404, 'Halaman tidak ditemukan');
  }

  const { page, limit, offset } = getPagination(req.query, { defaultLimit: 10, maxLimit: 100 });
  const search = cleanText(req.query.search || '');
  const category = normalizeText(req.query.category || '');
  const status = req.user ? parseOptionalFlag(req.query.status) : 1;
  const usersGroupId = parseOptionalInteger(req.query.usersGroupId, 'usersGroupId');

  const { rows, total } = await postModel.findAll({
    limit,
    offset,
    status,
    pagesId: existing.id,
    usersGroupId,
    category,
    search,
  });

  return success(res, rows, 'Daftar post halaman', buildMeta({ page, limit, total }));
});

/**
 * GET /api/v1/pages/:id/widgets
 * Widget milik satu halaman (relasi `pages.id = widget.pagesId`, 1 to many).
 * Relasinya harus sama persis, jadi widget global (`widget.pagesId IS NULL`)
 * tidak ikut di daftar ini.
 * Public: only active widgets (status = 1) of active & visible pages.
 * Logged in: every widget of the page, with optional filters.
 *
 * Query: page, limit, search, status, category
 */
const widgets = asyncHandler(async (req, res) => {
  const existing = await pageModel.findById(req.params.id);

  if (!existing) throw new HttpError(404, 'Halaman tidak ditemukan');

  // Guests must not see widgets of disabled or hidden pages (Unlisted is allowed).
  if (!req.user && (existing.status === 0 || existing.presence !== 1)) {
    throw new HttpError(404, 'Halaman tidak ditemukan');
  }

  const { page, limit, offset } = getPagination(req.query, { defaultLimit: 10, maxLimit: 100 });
  const search = cleanText(req.query.search || '');
  const category = normalizeText(req.query.category || '');
  const status = req.user ? parseOptionalFlag(req.query.status) : 1;

  const { rows, total } = await widgetModel.findAll({
    limit,
    offset,
    status,
    pagesId: existing.id,
    category,
    search,
  });

  return success(res, rows, 'Daftar widget halaman', buildMeta({ page, limit, total }));
});

/**
 * POST /api/v1/pages (role admin/editor)
 * Body: { name, url?, pagesId?, themes?, metadataDescription?, metadataKeywords?,
 *         metadataImage?, sorting?, href?, hrefTargetBlank?, ilock?, landingPage?,
 *         status?, presence?, post? }
 */
const create = asyncHandler(async (req, res) => {
  const name = normalizeText(req.body.name);
  const pagesId = normalizeInteger(req.body.pagesId, 'pagesId', { min: 0, fallback: 0 });

  await assertParentValid(pagesId);

  const page = await pageModel.create({
    pagesId,
    ilock: normalizeFlag(req.body.ilock, 'ilock', 0),
    landingPage: normalizeFlag(req.body.landingPage, 'landingPage', 0),
    status: normalizeStatus(req.body.status, 'status', 1),
    post: normalizeInteger(req.body.post, 'post', { min: 0, fallback: 0 }),
    name,
    slug: await resolveSlug(req.body.slug, name),
    url: await resolveUrl(req.body.url, name),
    themes: normalizeText(req.body.themes),
    metadataDescription: normalizeText(req.body.metadataDescription),
    metadataKeywords: normalizeText(req.body.metadataKeywords),
    metadataImage: normalizeText(req.body.metadataImage),
    sorting: normalizeInteger(req.body.sorting, 'sorting', { min: 0, max: SORTING_MAX, fallback: 999 }),
    href: normalizeText(req.body.href),
    hrefTargetBlank: normalizeFlag(req.body.hrefTargetBlank, 'hrefTargetBlank', 0),
    presence: normalizeFlag(req.body.presence, 'presence', 1),
    inputBy: req.user.id,
    updateBy: req.user.id,
  });

  return created(res, page, 'Halaman berhasil dibuat');
});

/**
 * PUT /api/v1/pages/:id (role admin/editor)
 * Partial update: only the fields present in the body are changed.
 */
const update = asyncHandler(async (req, res) => {
  const existing = await pageModel.findById(req.params.id);
  if (!existing) throw new HttpError(404, 'Halaman tidak ditemukan');

  if (existing.ilock === 1) {
    // A locked page only accepts a request that unlocks it ("ilock": 0) and
    // touches nothing else, otherwise it stays protected forever.
    const unlocking = req.body.ilock !== undefined
      && normalizeFlag(req.body.ilock, 'ilock', 1) === 0
      && !CONTENT_FIELDS.some((field) => req.body[field] !== undefined);

    if (!unlocking) {
      throw new HttpError(
        423,
        'Halaman terkunci (ilock = 1). Kirim {"ilock": 0} untuk membuka kunci terlebih dahulu',
      );
    }
  }

  const updates = await collectUpdates(req.body, existing);

  if (!Object.keys(updates).length) {
    throw new HttpError(400, 'Tidak ada data yang dikirim untuk diperbarui');
  }

  updates.updateBy = req.user.id;
  updates.updateDate = new Date();

  const page = await pageModel.update(existing.id, updates);

  return success(res, page, 'Halaman berhasil diperbarui');
});

/**
 * DELETE /api/v1/pages/:id (role admin/editor)
 * Soft delete: the row is kept, `presence` becomes 0 and `slug` becomes
 * `delete-<id>-<YYYYMMDDHHmmss>` so the original slug can be reused.
 * Locked pages and pages that still have children/posts cannot be deleted.
 */
const remove = asyncHandler(async (req, res) => {
  const existing = await pageModel.findById(req.params.id);
  if (!existing) throw new HttpError(404, 'Halaman tidak ditemukan');

  if (existing.ilock === 1) {
    throw new HttpError(423, 'Halaman terkunci (ilock = 1) sehingga tidak dapat dihapus');
  }

  if (await pageModel.hasChildren(existing.id)) {
    throw new HttpError(409, 'Halaman masih memiliki sub-halaman, pindahkan atau hapus sub-halaman terlebih dahulu');
  }

  const postTotal = await postModel.countByPage(existing.id);
  if (postTotal > 0) {
    throw new HttpError(
      409,
      `Halaman masih memiliki ${postTotal} post (pagesId = ${existing.id}), pindahkan atau hapus post terlebih dahulu`,
    );
  }

  await pageModel.remove(existing.id);

  return success(res, null, 'Halaman berhasil dihapus');
});

module.exports = { list, detail, posts, widgets, create, update, remove };
