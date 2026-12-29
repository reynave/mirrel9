const asyncHandler = require('../../helper/asyncHandler');
const HttpError = require('../../helper/httpError');
const pageModel = require('../../model/page.model');
const widgetModel = require('../../model/widget.model');
const { cleanHtml, cleanText } = require('../../helper/sanitize');
const { created, success } = require('../../helper/response');

const TEXT_MAX = 250;
const SORTING_MAX = 32767;

/** Long text columns (mediumtext) that are stripped from HTML. */
const LONG_TEXT_FIELDS = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'img'];

/**
 * Normalize a 0/1 flag from the request body.
 *
 * @param {unknown} value
 * @param {string} field
 * @param {number} fallback
 * @returns {number}
 */
function normalizeFlag(value, field, fallback) {
  if (value === undefined || value === null || value === '') return fallback;

  const flag = Number(value);
  if (flag !== 0 && flag !== 1) {
    throw new HttpError(422, `${field} must be 0 or 1`);
  }

  return flag;
}

/**
 * Normalize an integer with lower/upper bounds.
 *
 * @param {unknown} value
 * @param {string} field
 * @param {{ min?: number, max?: number, fallback: number }} options
 * @returns {number}
 */
function normalizeInteger(value, field, options) {
  if (value === undefined || value === null || value === '') return options.fallback;

  const number = Number(value);
  const min = options.min ?? 0;
  const max = options.max ?? Number.MAX_SAFE_INTEGER;

  if (!Number.isInteger(number) || number < min || number > max) {
    throw new HttpError(422, `${field} must be a number between ${min} and ${max}`);
  }

  return number;
}

/**
 * Clean short text (varchar 250) and enforce its maximum length.
 *
 * @param {unknown} value
 * @param {string} field
 * @param {number} [maxLength=TEXT_MAX]
 * @returns {string}
 */
function normalizeText(value, field, maxLength = TEXT_MAX) {
  const text = cleanText(value);

  if (text.length > maxLength) {
    throw new HttpError(422, `${field} must be at most ${maxLength} characters`);
  }

  return text;
}

/**
 * Convert a date value into the MySQL DATETIME format (YYYY-MM-DD HH:MM:SS).
 * Local date/time components are used (not `toISOString()`, which shifts to UTC)
 * so the DATETIME value sent by the CMS is stored as-is, exactly like
 * `formatDateTime()` in post.controller.js.
 *
 * @param {unknown} value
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
 * Make sure the target page of the widget exists when `pagesId` is filled in.
 *
 * @param {number} pagesId
 * @returns {Promise<void>}
 */
async function assertPageExists(pagesId) {
  if (!pagesId) return;

  const page = await pageModel.findById(pagesId);
  if (!page) {
    throw new HttpError(422, 'Page (pagesId) not found');
  }
}

/**
 * POST /api/v1/widgets
 * Creates a new widget (needs the admin/editor role through the /login session or a Bearer token).
 * Body: `{ category, pagesId?, title?, h1?..h6?, img?, href?, content?, publishedDate?, sorting?, status? }`.
 * An empty `pagesId` means a global widget (`NULL`); `title` defaults to `category`,
 * `h1` defaults to `title`, `sorting` defaults to 999, `status` defaults to 1.
 */
const create = asyncHandler(async (req, res) => {
  const category = normalizeText(req.body.category, 'category');
  if (!category) {
    throw new HttpError(422, 'Widget category is required');
  }

  const pagesId = normalizeInteger(req.body.pagesId, 'pagesId', {
    min: 0,
    max: Number.MAX_SAFE_INTEGER,
    fallback: 0,
  });
  await assertPageExists(pagesId);

  const title = normalizeText(req.body.title, 'title') || category;
  const data = {
    pagesId: pagesId || null,
    category,
    title,
    href: normalizeText(req.body.href, 'href'),
    content: req.body.content === undefined ? '' : cleanHtml(req.body.content),
    publishedDate: formatDateTime(req.body.publishedDate || new Date()),
    sorting: normalizeInteger(req.body.sorting, 'sorting', {
      min: 0,
      max: SORTING_MAX,
      fallback: 999,
    }),
    status: normalizeFlag(req.body.status, 'status', 1),
    inputBy: req.user.id,
    updateBy: req.user.id,
  };

  // h1..h6 and img are NOT NULL columns without a default; h1 defaults to title.
  LONG_TEXT_FIELDS.forEach((field) => {
    if (req.body[field] === undefined) {
      data[field] = field === 'h1' ? title : '';
      return;
    }
    data[field] = cleanText(req.body[field]);
  });

  const widget = await widgetModel.create(data);

  return created(res, widget, 'Widget created successfully');
});

/**
 * PUT /api/v1/widgets/sorting
 * Saves the widget order produced by drag & drop into the `sorting` column.
 * Body: `{ category, items: [{ id, sorting }] }`; updates are limited to rows
 * with that `category` (`WHERE category = ? AND id IN (...)`).
 */
const updateSorting = asyncHandler(async (req, res) => {
  const category = normalizeText(req.body.category, 'category');
  if (!category) {
    throw new HttpError(422, 'Widget category is required');
  }

  const sourceItems = Array.isArray(req.body.items) ? req.body.items : [];
  if (!sourceItems.length) {
    throw new HttpError(422, 'items must be an array with at least 1 widget');
  }

  const seenIds = new Set();
  const items = sourceItems.map((item, index) => {
    const id = normalizeInteger(item && item.id, `items[${index}].id`, {
      min: 1,
      max: Number.MAX_SAFE_INTEGER,
      fallback: 0,
    });
    if (!id) {
      throw new HttpError(422, `items[${index}].id is required`);
    }
    if (seenIds.has(id)) {
      throw new HttpError(422, `items[${index}].id is a duplicate`);
    }
    seenIds.add(id);

    return {
      id,
      sorting: normalizeInteger(item && item.sorting, `items[${index}].sorting`, {
        min: 0,
        max: SORTING_MAX,
        fallback: 0,
      }),
    };
  });

  const updated = await widgetModel.updateSortingByCategory(category, items, req.user.id);

  return success(res, { category, items, updated }, 'Widget order saved successfully');
});

/**
 * Collect the columns sent in the PUT body so a partial update never overwrites
 * fields the client did not mention (same as `collectUpdates()` in
 * post.controller.js).
 *
 * @param {object} body
 * @param {object} existing
 * @returns {Promise<object>}
 */
async function collectUpdates(body, existing) {
  const updates = {};

  if (body.category !== undefined) {
    const category = normalizeText(body.category, 'category');
    if (!category) {
      throw new HttpError(422, 'Widget category is required');
    }
    updates.category = category;
  }

  if (body.title !== undefined) {
    updates.title = normalizeText(body.title, 'title');
  }

  if (body.href !== undefined) {
    updates.href = normalizeText(body.href, 'href');
  }

  if (body.pagesId !== undefined) {
    const pagesId = normalizeInteger(body.pagesId, 'pagesId', { min: 0, fallback: 0 });
    await assertPageExists(pagesId);
    // A `pagesId` of 0 means a global widget (`widget.pagesId` = NULL).
    updates.pagesId = pagesId || null;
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
 * GET /api/v1/widgets/:id
 * One widget (needs the admin/editor role) for the CMS edit screen.
 */
const detail = asyncHandler(async (req, res) => {
  const widget = await widgetModel.findById(req.params.id);

  if (!widget) {
    throw new HttpError(404, 'Widget not found');
  }

  return success(res, widget, 'Widget detail');
});

/**
 * PUT /api/v1/widgets/:id (role admin/editor)
 * Partial update: only the fields present in the body are changed.
 */
const update = asyncHandler(async (req, res) => {
  const existing = await widgetModel.findById(req.params.id);
  if (!existing) {
    throw new HttpError(404, 'Widget not found');
  }

  const updates = await collectUpdates(req.body, existing);

  if (!Object.keys(updates).length) {
    throw new HttpError(400, 'No data was sent to update');
  }

  updates.updateBy = req.user.id;
  updates.updateDate = new Date();

  const widget = await widgetModel.update(existing.id, updates);

  return success(res, widget, 'Widget updated successfully');
});

/**
 * DELETE /api/v1/widgets/:id (role admin/editor, /login session or Bearer token)
 * Deletes one widget; used by the `.mirrel9-delete-handle` button in the
 * `themes/view/pages.ejs` widget grid (only rendered while logged in).
 */
const remove = asyncHandler(async (req, res) => {
  const existing = await widgetModel.findById(req.params.id);
  if (!existing) {
    throw new HttpError(404, 'Widget not found');
  }

  await widgetModel.remove(existing.id);

  return success(res, null, 'Widget deleted successfully');
});

module.exports = { create, detail, update, remove, updateSorting };
