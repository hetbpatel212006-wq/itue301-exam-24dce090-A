export function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error)

  let status = Number.isInteger(error?.statusCode) ? error.statusCode : error?.status
  let message = error?.message
  let errors

  if (error?.code === 11000) {
    status = 409
    const fields = Object.keys(error.keyPattern ?? error.keyValue ?? {})
    if (fields.includes('email')) message = 'An account with this email already exists.'
    else if (fields.includes('slotKey') || fields.includes('doctorId')) {
      message = 'That doctor and time slot are already booked.'
    } else if (fields.includes('appointmentNo')) message = 'Appointment number already exists.'
    else message = 'A record with these values already exists.'
  } else if (error?.name === 'ValidationError') {
    status = 400
    message = 'Validation failed.'
    errors = Object.values(error.errors ?? {}).map((validationError) => validationError.message)
  } else if (error?.name === 'CastError') {
    status = 400
    message = `Invalid value for ${error.path ?? 'database'} field.`
  } else if (error?.name === 'JsonWebTokenError' || error?.name === 'TokenExpiredError') {
    status = 401
    message = 'Invalid or expired token.'
  }

  if (!Number.isInteger(status) || status < 400 || status > 599) status = 500
  if (status === 500) {
    console.error(error)
    message = 'An unexpected server error occurred.'
  }
  const response = {
    success: false,
    message: message ?? 'The request could not be completed.',
  }
  if (errors) response.errors = errors
  return res.status(status).json(response)
}
