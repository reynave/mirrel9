const widgetModel = require('../model/widget.model');

/**
 * Helper `context.widgets(category, options)` untuk theme controller.
 *
 * Mengembalikan ARRAY baris `widget` aktif (`status = 1`) untuk satu
 * `category` (`WHERE category = ?`), urut `sorting` ASC lalu `id` ASC. Bila
 * `category` kosong, semua widget aktif dikembalikan.
 *
 * Bila `category` non-kosong belum punya widget, helper otomatis INSERT satu
 * widget default (`title` = category, `h1` = title, `status` = 1,
 * `sorting` = 999) lalu mengembalikan array berisi baris tersebut. Database
 * error -> array kosong.
 *
 * Options:
 * - `status`: default `1`; kirim `null` untuk semua status.
 * - `pagesId`: bila diisi, widget milik halaman tersebut + widget global
 *   (`pagesId IS NULL`) ikut diambil; widget default dibuat untuk page ini.
 * - `title`, `h1`, `content`, `sorting`, `inputBy`, `updateBy`: nilai opsional
 *   untuk widget yang di-auto-insert.
 * - `login`: default `false`; bila `true`, hasil array diproses
 *   `asLoginWidgets` sehingga `title`/`h1`..`h6` menjadi inline
 *   contenteditable dan `content` menjadi Quill widget (baris asli tidak
 *   diubah dan tetap array widget). `table` opsional untuk alias CMS target
 *   editor (default `widgets`).
 *
 * Setiap baris hasil juga selalu punya `action` (aksi kartu widget ala CMS):
 * - `login` true  -> markup handle drag + badge delete + tombol Edit
 *   (`widgetActionHtml(row.id)` di `system/helper/editor.js`)
 * - `login` false -> `''`
 * View cukup mencetak `<%- item.action %>` tanpa cabang `if (login)` dan tanpa
 * helper tambahan di theme controller.
 *
 * Contoh:
 *   const widgets = await context.widgets('HAHAHA'); // array widget category
 *   const global = await context.widgets('footer', { pagesId: page.id });
 *   const editable = await context.widgets('pagesWidgets', { login });
 */
async function widgets(category = '', options = {}) {
  let key = category;
  let opts = options;

  if (category && typeof category === 'object') {
    opts = category;
    key = opts.category || '';
  }

  const safeOptions = opts && typeof opts === 'object' ? opts : {};
  const categoryKey = key == null ? '' : String(key).trim();
  const status = safeOptions.status === undefined ? 1 : safeOptions.status;
  const pagesId = safeOptions.pagesId === undefined ? null : safeOptions.pagesId;
  const login = Boolean(safeOptions.login);

  let rows;

  try {
    rows = await widgetModel.findByCategory(categoryKey, { status, pagesId });

    if (categoryKey && rows.length === 0) {
      const insertStatus = status === null || status === undefined ? 1 : status;
      const insertPagesId = pagesId === null || pagesId === undefined || pagesId === ''
        ? null
        : pagesId;
      const title = safeOptions.title !== undefined && safeOptions.title !== null
        ? String(safeOptions.title)
        : categoryKey;

      await widgetModel.createIfMissing({
        pagesId: insertPagesId,
        category: categoryKey,
        title,
        h1: safeOptions.h1 === undefined || safeOptions.h1 === null ? title : String(safeOptions.h1),
        content: safeOptions.content === undefined || safeOptions.content === null
          ? ''
          : String(safeOptions.content),
        sorting: safeOptions.sorting === undefined ? 999 : safeOptions.sorting,
        status: insertStatus,
        inputBy: safeOptions.inputBy === undefined ? 1 : safeOptions.inputBy,
        updateBy: safeOptions.updateBy === undefined ? 1 : safeOptions.updateBy,
      });

      rows = await widgetModel.findByCategory(categoryKey, { status, pagesId });
    }
  } catch (error) {
    return [];
  }

  // Lazy require keeps the widget helper light and avoids circular deps at boot.
  const { asLoginWidgets, widgetActionRows } = require('./editor');

  if (!login) return widgetActionRows(rows, false);

  const editable = await asLoginWidgets(rows, { login: true, table: safeOptions.table });
  return widgetActionRows(editable, true);
}

widgets.all = widgets;

module.exports = widgets;
