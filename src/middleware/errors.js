export class AppError extends Error {
  constructor(status, message, conflictsWith) {
    super(message);
    this.status = status;
    if (conflictsWith) this.conflictsWith = conflictsWith;
  }
}

export function errorHandler(err, req, res, next) {
  if (err.name === 'CastError') {
    return res.status(404).json({ error: 'Resource not found' });
  }
  if (err.name === 'ValidationError') {
    return res.status(422).json({ error: err.message });
  }

  const status = err.status || 500;
  const body = { error: err.message || 'Internal server error' };
  if (err.conflictsWith) body.conflictsWith = err.conflictsWith;
  if (process.env.NODE_ENV !== 'production') body.stack = err.stack;

  res.status(status).json(body);
}
