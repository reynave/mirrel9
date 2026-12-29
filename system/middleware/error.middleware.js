const HttpError = require('../helper/httpError');
const { fail } = require('../helper/response');
const { wantsJsonData } = require('../helper/request');

const DB_UNAVAILABLE_CODES = ['ECONNREFUSED', 'PROTOCOL_CONNECTION_LOST', 'ER_ACCESS_DENIED_ERROR', 'ER_BAD_DB_ERROR'];

function wantsJson(req) {
  // `/api/*`, XHR requests, or website pages with `?data=json` (see web.controller).
  return req.path.startsWith('/api') || req.xhr === true || wantsJsonData(req);
}

/**
 * Handler for requests that match no route.
 */
function notFoundHandler(req, res) {
  if (wantsJson(req)) {
    return fail(res, 404, `Endpoint ${req.method} ${req.originalUrl} not found`);
  }

  return res.status(404).render('error/404', {
    title: 'Page not found',
    url: req.originalUrl,
  });
}

/**
 * Centralized error handler.
 * - DB errors are mapped to 503 / 409.
 * - Internal errors never leak the stack in production.
 */
function errorHandler(error, req, res, next) { // eslint-disable-line no-unused-vars
  let statusCode = error.statusCode || 500;
  let message = error.message || 'Internal server error';
  let errors = error.errors || null;

  if (error.code === 'ER_DUP_ENTRY') {
    statusCode = 409;
    message = 'The submitted data is already registered (duplicate)';
  } else if (DB_UNAVAILABLE_CODES.includes(error.code)) {
    statusCode = 503;
    message = 'Database connection failed. Make sure MySQL is running and run "npm run db:setup".';
  } else if (error.name === 'SyntaxError' && 'body' in error) {
    statusCode = 400;
    message = 'The request body is not valid JSON';
  }

  if (statusCode >= 500) {
    console.error('[ERROR]', req.method, req.originalUrl);
    console.error(error);
  }

  if (res.headersSent) return next(error);

  if (wantsJson(req)) {
    return fail(res, statusCode, message, errors);
  }

  const view = statusCode === 404 ? 'error/404' : 'error/500';

  return res.status(statusCode).render(view, {
    title: statusCode === 404 ? 'Page not found' : 'An error occurred',
    url: req.originalUrl,
    statusCode,
    message,
    stack: process.env.NODE_ENV === 'production' ? null : error.stack,
  });
}

module.exports = { notFoundHandler, errorHandler };
