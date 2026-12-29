const multer = require('multer');
const HttpError = require('../helper/httpError');

/**
 * Multer middleware for the CMS editor uploads (clipboard images).
 *
 * Files are kept in memory (`multer.memoryStorage()`) so the controller can
 * verify the real file signature before writing to
 * `public/upload/clipboard/`. Only one image per request is accepted, with the
 * multipart field name `image` and a 5 MB size limit.
 */

const MAX_FILE_SIZE = 5 * 1024 * 1024;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_SIZE, files: 1 },
  fileFilter(req, file, cb) {
    if (!/^image\/(png|jpe?g|gif|webp)$/i.test(String(file.mimetype || ''))) {
      cb(new HttpError(400, 'The image must be PNG, JPEG, GIF, or WebP'));
      return;
    }
    cb(null, true);
  },
});

const singleImage = upload.single('image');

/**
 * Accept one clipboard image from the multipart field `image` and map multer
 * errors to HttpError so the central error handler can format them.
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 */
function uploadClipboardImage(req, res, next) {
  singleImage(req, res, (error) => {
    if (!error) return next();
    if (error instanceof HttpError) return next(error);

    if (error.code === 'LIMIT_FILE_SIZE') {
      return next(new HttpError(413, `The image size must not exceed ${MAX_FILE_SIZE / (1024 * 1024)} MB`));
    }
    if (error.code === 'LIMIT_UNEXPECTED_FILE') {
      return next(new HttpError(400, "An image file is required in the 'image' field"));
    }
    if (error.code === 'LIMIT_FILE_COUNT') {
      return next(new HttpError(400, 'Only one image may be uploaded per request'));
    }

    return next(new HttpError(400, error.message || 'The image upload could not be processed'));
  });
}

module.exports = { MAX_FILE_SIZE, uploadClipboardImage };
