const pageModel = require('../model/page.model');
const { buildNavigation } = require('../helper/navigation');

/**
 * Load the visible page tree once per web request and expose it to every EJS
 * view as `navigation`. `navigationRows` keeps the same rows in flat form so a
 * controller can reuse them (breadcrumb, children, page data) without a second
 * query. The public site must keep rendering when MySQL is down, so a failure
 * only logs a warning and renders an empty menu.
 *
 * @type {import('express').RequestHandler}
 */
async function loadNavigation(req, res, next) {
  res.locals.navigationRows = [];
  res.locals.navigation = [];

  try {
    const pages = await pageModel.findNavigation();
    res.locals.navigationRows = pages;
    res.locals.navigation = buildNavigation(pages);
  } catch (error) {
    console.error('[WEB] Failed to load page navigation:', error.code || error.message);
  }

  next();
}

/**
 * Flat `pages` rows already loaded by `loadNavigation` for this request.
 * Returns `null` when the middleware did not run (e.g. a controller called
 * directly), so the caller can fall back to `pageModel.findNavigation()`.
 *
 * @param {import('express').Response} res
 * @returns {Array<object>|null}
 */
function getNavigationRows(res) {
  const rows = res && res.locals ? res.locals.navigationRows : null;

  return Array.isArray(rows) ? rows : null;
}

module.exports = { loadNavigation, getNavigationRows };
