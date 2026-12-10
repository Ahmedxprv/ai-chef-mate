class ApiError extends Error {
  constructor(status, message, code = 'ERROR', details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
  static badRequest(msg, details) { return new ApiError(400, msg, 'BAD_REQUEST', details); }
  static unauthorized(msg = 'Authentication required') { return new ApiError(401, msg, 'UNAUTHORIZED'); }
  static forbidden(msg = 'You do not have access to this resource') { return new ApiError(403, msg, 'FORBIDDEN'); }
  static notFound(msg = 'Resource not found') { return new ApiError(404, msg, 'NOT_FOUND'); }
  static conflict(msg) { return new ApiError(409, msg, 'CONFLICT'); }
  static unavailable(msg, code = 'SERVICE_UNAVAILABLE') { return new ApiError(503, msg, code); }
}
module.exports = ApiError;
