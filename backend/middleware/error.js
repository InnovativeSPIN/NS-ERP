import ErrorResponse from '../utils/errorResponse.js';
import { isLockError, LOCK_MESSAGE } from '../utils/recordLock.js';

const GENERIC = 'Something went wrong on the server. Please try again.';

const errorHandler = (err, req, res, next) => {
  let error = { ...err };
  error.message = err.message;

  // also covers controllers that wrap the database error in their own 500
  if (isLockError(err)) {
    error = new ErrorResponse(LOCK_MESSAGE, 403);
  } else if (err.name === 'SequelizeUniqueConstraintError') {
    const taken = err.errors?.[0]?.value;
    error = new ErrorResponse(taken ? `"${taken}" is already used by another record. Use a different value.` : 'This value is already used by another record', 400);
  } else if (err.name === 'SequelizeValidationError') {
    error = new ErrorResponse(err.errors.map((val) => val.message).join(', '), 400);
  } else if (err.name === 'SequelizeForeignKeyConstraintError') {
    error = new ErrorResponse('A referenced record does not exist or is still in use', 400);
  } else if (err.type === 'entity.parse.failed') {
    error = new ErrorResponse('The request body is not valid JSON', 400);
  } else if (/Incorrect \w+ value|Data truncated|Data too long|Out of range value|has invalid "undefined" value/.test(err.message || '')) {
    error = new ErrorResponse('Some fields are missing or have invalid values', 400);
  }

  const status = error.statusCode || err.status || 500;
  if (status >= 500) console.error(`${req.method} ${req.originalUrl}:`, err.stack || err);
  else if (error !== err) console.warn(`${req.method} ${req.originalUrl}: ${err.message}`);

  if (res.headersSent) return next(err);

  const message = status >= 500 ? GENERIC : error.message || 'Request failed';
  res.status(status).json({ success: false, error: message, message });
};

// Controllers that answer 500 themselves must not leak database or code details
export const hideServerErrorDetails = (req, res, next) => {
  const send = res.json.bind(res);
  res.json = (body) => {
    // publicMessage: wording the controller wrote on purpose for the user
    if (res.statusCode < 500 || body?.error === GENERIC || res.locals.publicMessage) return send(body);
    console.error(`${req.method} ${req.originalUrl}:`, body?.error || body?.message || body);
    return send({ success: false, error: GENERIC, message: GENERIC });
  };
  next();
};

export default errorHandler;
