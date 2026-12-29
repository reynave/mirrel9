const { validationResult } = require('express-validator');
const HttpError = require('../helper/httpError');

/**
 * Mounted after the express-validator chain.
 * Turns the validation result into a uniform 422 error.
 */
module.exports = function validate(req, res, next) {
  const result = validationResult(req);
  if (result.isEmpty()) return next();

  const errors = result.array({ onlyFirstError: true }).map((error) => ({
    field: error.path,
    location: error.location,
    message: error.msg,
  }));

  return next(new HttpError(422, 'The submitted data is invalid', errors));
};
