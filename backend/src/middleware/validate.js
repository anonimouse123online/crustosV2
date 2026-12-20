import { AppError } from '../errors.js';
export const validate = schema => (req, _res, next) => {
  const result = schema.safeParse(req.body);
  if (!result.success) return next(new AppError(400, 'Request validation failed', 'VALIDATION_ERROR'));
  req.body = result.data;
  next();
};
