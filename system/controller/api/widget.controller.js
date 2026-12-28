const asyncHandler = require('../../helper/asyncHandler');
const HttpError = require('../../helper/httpError');
const pageModel = require('../../model/page.model');
const widgetModel = require('../../model/widget.model');
const { cleanHtml, cleanText } = require('../../helper/sanitize');
const { created, success } = require('../../helper/response');

const TEXT_MAX = 250;
const SORTING_MAX = 32767;

/** Kolom teks panjang (mediumtext) yang dibersihkan dari HTML. */
const LONG_TEXT_FIELDS = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'img'];

/**
 * Menormalkan flag angka 0/1 dari body request.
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
    throw new HttpError(422, `${field} harus 0 atau 1`);
  }

  return flag;
}

/**
 * Menormalkan angka bulat dengan batas bawah/atas.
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
    throw new HttpError(422, `${field} harus angka ${min}-${max}`);
  }

  return number;
}

/**
 * Membersihkan teks pendek (varchar 250) dan membatasi panjangnya.
 *
 * @param {unknown} value
 * @param {string} field
 * @param {number} [maxLength=TEXT_MAX]
 * @returns {string}
 */
function normalizeText(value, field, maxLength = TEXT_MAX) {
  const text = cleanText(value);

  if (text.length > maxLength) {
    throw new HttpError(422, `${field} maksimal ${maxLength} karakter`);
  }

  return text;
}

/**
 * Mengubah nilai tanggal menjadi format MySQL DATETIME (YYYY-MM-DD HH:MM:SS).
 * Komponen tanggal/jam lokal dipakai (bukan `toISOString()` yang menggeser ke UTC)
 * supaya nilai DATETIME yang dikirim CMS tersimpan apa adanya, sama seperti
 * `formatDateTime()` di post.controller.js.
 *
 * @param {unknown} value
 * @returns {string}
 */
function formatDateTime(value) {
  const date = value instanceof Date ? value : new Date(String(value).replace(' ', 'T'));

  if (Number.isNaN(date.getTime())) {
    throw new HttpError(422, 'publishedDate harus tanggal yang valid');
  }

  const pad = (part) => String(part).padStart(2, '0');
  const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  const time = `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
  return `${day} ${time}`;
}

/**
 * Memastikan halaman tujuan widget ada bila `pagesId` diisi.
 *
 * @param {number} pagesId
 * @returns {Promise<void>}
 */
async function assertPageExists(pagesId) {
  if (!pagesId) return;

  const page = await pageModel.findById(pagesId);
  if (!page) {
    throw new HttpError(422, 'Halaman (pagesId) tidak ditemukan');
  }
}

/**
 * POST /api/v1/widgets
 * Membuat widget baru (butuh role admin/editor lewat session /login atau Bearer token).
 * Body: `{ category, pagesId?, title?, h1?..h6?, img?, href?, content?, publishedDate?, sorting?, status? }`.
 * `pagesId` kosong berarti widget global (`NULL`); `title` default ke `category`,
 * `h1` default ke `title`, `sorting` default 999, `status` default 1.
 */
const create = asyncHandler(async (req, res) => {
  const category = normalizeText(req.body.category, 'category');
  if (!category) {
    throw new HttpError(422, 'Kategori widget wajib diisi');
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

  // h1..h6 dan img adalah kolom NOT NULL tanpa default; h1 default ke title.
  LONG_TEXT_FIELDS.forEach((field) => {
    if (req.body[field] === undefined) {
      data[field] = field === 'h1' ? title : '';
      return;
    }
    data[field] = cleanText(req.body[field]);
  });

  const widget = await widgetModel.create(data);

  return created(res, widget, 'Widget berhasil dibuat');
});

/**
 * PUT /api/v1/widgets/sorting
 * Menyimpan urutan widget hasil drag & drop ke kolom `sorting`.
 * Body: `{ category, items: [{ id, sorting }] }`; update dibatasi ke baris
 * dengan `category` tersebut (`WHERE category = ? AND id IN (...)`).
 */
const updateSorting = asyncHandler(async (req, res) => {
  const category = normalizeText(req.body.category, 'category');
  if (!category) {
    throw new HttpError(422, 'Kategori widget wajib diisi');
  }

  const sourceItems = Array.isArray(req.body.items) ? req.body.items : [];
  if (!sourceItems.length) {
    throw new HttpError(422, 'items wajib berupa array minimal 1 widget');
  }

  const seenIds = new Set();
  const items = sourceItems.map((item, index) => {
    const id = normalizeInteger(item && item.id, `items[${index}].id`, {
      min: 1,
      max: Number.MAX_SAFE_INTEGER,
      fallback: 0,
    });
    if (!id) {
      throw new HttpError(422, `items[${index}].id wajib diisi`);
    }
    if (seenIds.has(id)) {
      throw new HttpError(422, `items[${index}].id duplikat`);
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

  return success(res, { category, items, updated }, 'Urutan widget berhasil disimpan');
});

/**
 * Kumpulkan kolom yang dikirim di body PUT supaya partial update tidak menimpa
 * field yang tidak disebut client (sama dengan `collectUpdates()` di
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
      throw new HttpError(422, 'Kategori widget wajib diisi');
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
    // `pagesId` 0 berarti widget global (kolom `widget.pagesId` = NULL).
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
 * Detail satu widget (butuh role admin/editor) untuk layar edit CMS.
 */
const detail = asyncHandler(async (req, res) => {
  const widget = await widgetModel.findById(req.params.id);

  if (!widget) {
    throw new HttpError(404, 'Widget tidak ditemukan');
  }

  return success(res, widget, 'Detail widget');
});

/**
 * PUT /api/v1/widgets/:id (role admin/editor)
 * Partial update: hanya field yang ada di body yang diubah.
 */
const update = asyncHandler(async (req, res) => {
  const existing = await widgetModel.findById(req.params.id);
  if (!existing) {
    throw new HttpError(404, 'Widget tidak ditemukan');
  }

  const updates = await collectUpdates(req.body, existing);

  if (!Object.keys(updates).length) {
    throw new HttpError(400, 'Tidak ada data yang dikirim untuk diperbarui');
  }

  updates.updateBy = req.user.id;
  updates.updateDate = new Date();

  const widget = await widgetModel.update(existing.id, updates);

  return success(res, widget, 'Widget berhasil diperbarui');
});

/**
 * DELETE /api/v1/widgets/:id (role admin/editor, session /login atau Bearer token)
 * Menghapus satu widget; dipakai tombol `.mirrel9-delete-handle` di widget grid
 * `themes/view/pages.ejs` (hanya dirender saat login).
 */
const remove = asyncHandler(async (req, res) => {
  const existing = await widgetModel.findById(req.params.id);
  if (!existing) {
    throw new HttpError(404, 'Widget tidak ditemukan');
  }

  await widgetModel.remove(existing.id);

  return success(res, null, 'Widget berhasil dihapus');
});

module.exports = { create, detail, update, remove, updateSorting };
