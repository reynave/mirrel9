const asyncHandler = require('../../helper/asyncHandler');
const HttpError = require('../../helper/httpError');
const postModel = require('../../model/post.model');
const pageModel = require('../../model/page.model');
const { cleanHtml, cleanText } = require('../../helper/sanitize');
const { slugify } = require('../../helper/slug');
const { getPagination, buildMeta } = require('../../helper/pagination');
const { success, created } = require('../../helper/response');

const TEXT_MAX = 250;
const SORTING_MAX = 32767;
const SLUG_FALLBACK = 'post';

/** Long text columns (mediumtext) that are stripped from HTML. */
const LONG_TEXT_FIELDS = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'img'];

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

  throw new HttpError(422, `${field} must be 0 or 1`);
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
    throw new HttpError(422, `${field} must be an integer between ${min} and ${max}`);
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
 * Turn a raw slug into a single URL-safe segment ("Judul Post" -> "judul-post").
 *
 * @param {*} value
 * @returns {string}
 */
function normalizeSlugValue(value) {
  return slugify(cleanText(value));
}

/**
 * Build a slug that is not used by another post yet ("judul-post", "judul-post-2", ...).
 *
 * @param {*} rawSlug
 * @param {string} fallbackSource - usually the post title
 * @param {number|null} excludeId
 * @returns {Promise<string>}
 */
async function resolveSlug(rawSlug, fallbackSource, excludeId = null) {
  const base = normalizeSlugValue(rawSlug) || normalizeSlugValue(fallbackSource) || SLUG_FALLBACK;
  let candidate = base;
  let counter = 1;

  while (await postModel.slugExists(candidate, excludeId)) {
    counter += 1;
    candidate = `${base}-${counter}`;
  }

  return candidate;
}

/**
 * A post may point at a page (`pagesId`); 0 means "no page".
 *
 * @param {number} pagesId
 * @returns {Promise<void>}
 */
async function assertPageExists(pagesId) {
  if (!pagesId) return;

  const page = await pageModel.findById(pagesId);
  if (!page) throw new HttpError(422, 'Page (pagesId) not found');
}

/**
 * Convert an ISO 8601 string or a Date into MySQL DATETIME ("YYYY-MM-DD HH:MM:SS").
 * The pool uses `dateStrings: true`, so a plain string keeps the response stable.
 *
 * @param {*} value
 * @returns {string}
 */
function formatDateTime(value) {
  const date = value instanceof Date ? value : new Date(String(value).replace(' ', 'T'));
  if (Number.isNaN(date.getTime())) {
    throw new HttpError(422, 'publishedDate must be a valid date');
  }

  const pad = (part) => String(part).padStart(2, '0');
  const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  const time = `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
  return `${day} ${time}`;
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
 * Read an optional integer filter (pagesId, usersGroupId) from the query string.
 *
 * @param {*} value
 * @param {string} field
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

  if (body.title !== undefined) {
    updates.title = normalizeText(body.title);
  }

  if (body.slug !== undefined) {
    updates.slug = await resolveSlug(body.slug, updates.title || existing.title, existing.id);
  }

  if (body.category !== undefined) {
    updates.category = normalizeText(body.category);
  }

  if (body.usersGroupId !== undefined) {
    updates.usersGroupId = normalizeInteger(body.usersGroupId, 'usersGroupId', {
      min: 0,
      fallback: existing.usersGroupId,
    });
  }

  if (body.pagesId !== undefined) {
    const pagesId = normalizeInteger(body.pagesId, 'pagesId', { min: 0, fallback: 0 });
    await assertPageExists(pagesId);
    updates.pagesId = pagesId;
  }

  if (body.sorting !== undefined) {
    updates.sorting = normalizeInteger(body.sorting, 'sorting', {
      min: 0,
      max: SORTING_MAX,
      fallback: existing.sorting,
    });
  }

  if (body.status !== undefined) {
    updates.status = normalizeFlag(body.status, 'status', existing.status);
  }

  if (body.publishedDate !== undefined && body.publishedDate !== '') {
    updates.publishedDate = formatDateTime(body.publishedDate);
  }

  if (body.content !== undefined) {
    updates.content = cleanHtml(body.content);
  }

  LONG_TEXT_FIELDS.forEach((field) => {
    if (body[field] !== undefined) {
      updates[field] = cleanText(body[field]);
    }
  });

  return updates;
}

/**
 * GET /api/v1/posts
 * Public: only published posts (status = 1).
 * Logged in: every post, with optional filters.
 *
 * Query: page, limit, search, status, pagesId, usersGroupId, category
 */
const list = asyncHandler(async (req, res) => {
  const { page, limit, offset } = getPagination(req.query, { defaultLimit: 10, maxLimit: 100 });
  const search = cleanText(req.query.search || '');
  const category = normalizeText(req.query.category || '');

  const status = req.user ? parseOptionalFlag(req.query.status) : 1;
  const pagesId = parseOptionalInteger(req.query.pagesId, 'pagesId');
  const usersGroupId = parseOptionalInteger(req.query.usersGroupId, 'usersGroupId');

  const { rows, total } = await postModel.findAll({
    limit,
    offset,
    status,
    pagesId,
    usersGroupId,
    category,
    search,
  });

  return success(res, rows, 'Post list', buildMeta({ page, limit, total }));
});

/**
 * GET /api/v1/posts/:id
 */
const detail = asyncHandler(async (req, res) => {
  const post = await postModel.findById(req.params.id);

  if (!post) throw new HttpError(404, 'Post not found');

  // Guests must not see unpublished posts.
  if (!req.user && post.status !== 1) {
    throw new HttpError(404, 'Post not found');
  }

  return success(res, post, 'Post detail');
});

/**
 * POST /api/v1/posts (role admin/editor)
 * Body: { title, slug?, category?, pagesId?, usersGroupId?, h1?, h2?, h3?, h4?, h5?, h6?,
 *         img?, content?, publishedDate?, sorting?, status? }
 */
const create = asyncHandler(async (req, res) => {
  const title = normalizeText(req.body.title);
  const pagesId = normalizeInteger(req.body.pagesId, 'pagesId', { min: 0, fallback: 0 });

  await assertPageExists(pagesId);

  const data = {
    usersGroupId: normalizeInteger(req.body.usersGroupId, 'usersGroupId', { min: 0, fallback: 0 }),
    pagesId,
    category: normalizeText(req.body.category),
    slug: await resolveSlug(req.body.slug, title),
    title,
    publishedDate: formatDateTime(req.body.publishedDate || new Date()),
    content: req.body.content === undefined ? '' : cleanHtml(req.body.content),
    sorting: normalizeInteger(req.body.sorting, 'sorting', { min: 0, max: SORTING_MAX, fallback: 999 }),
    status: normalizeFlag(req.body.status, 'status', 1),
    inputBy: req.user.id,
    updateBy: req.user.id,
  };

  // h1..h6 and img are NOT NULL columns without a default.
  LONG_TEXT_FIELDS.forEach((field) => {
    data[field] = req.body[field] === undefined ? '' : cleanText(req.body[field]);
  });

  const post = await postModel.create(data);

  return created(res, post, 'Post created successfully');
});

/**
 * PUT /api/v1/posts/:id (role admin/editor)
 * Partial update: only the fields present in the body are changed.
 */
const update = asyncHandler(async (req, res) => {
  const existing = await postModel.findById(req.params.id);
  if (!existing) throw new HttpError(404, 'Post not found');

  const updates = await collectUpdates(req.body, existing);

  if (!Object.keys(updates).length) {
    throw new HttpError(400, 'No data was sent to update');
  }

  updates.updateBy = req.user.id;
  updates.updateDate = new Date();

  const post = await postModel.update(existing.id, updates);

  return success(res, post, 'Post updated successfully');
});

/**
 * DELETE /api/v1/posts/:id (role admin/editor)
 */
const remove = asyncHandler(async (req, res) => {
  const existing = await postModel.findById(req.params.id);
  if (!existing) throw new HttpError(404, 'Post not found');

  await postModel.remove(existing.id);

  return success(res, null, 'Post deleted successfully');
});

module.exports = { list, detail, create, update, remove };
