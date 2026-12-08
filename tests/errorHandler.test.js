import assert from 'node:assert/strict'
import test from 'node:test'
import { errorHandler } from '../server/middleware/errorHandler.js'

function handle(error) {
  const result = {}
  const response = {
    headersSent: false,
    status(statusCode) {
      result.statusCode = statusCode
      return this
    },
    json(body) {
      result.body = body
      return body
    },
  }

  errorHandler(error, {}, response, (nextError) => {
    throw nextError
  })
  return result
}

test('Mongoose validation errors return a message list without exposing the raw error', () => {
  const result = handle({
    name: 'ValidationError',
    message: 'raw mongoose validation error',
    errors: {
      email: { message: 'Email is invalid.' },
      phone: { message: 'Phone must contain 10 digits.' },
    },
  })

  assert.equal(result.statusCode, 400)
  assert.equal(result.body.message, 'Validation failed.')
  assert.deepEqual(result.body.errors, ['Email is invalid.', 'Phone must contain 10 digits.'])
})

test('duplicate keys and invalid ObjectIds map to safe client errors', () => {
  const duplicate = handle({
    code: 11000,
    keyPattern: { email: 1 },
    message: 'raw duplicate key details',
  })
  assert.equal(duplicate.statusCode, 409)
  assert.equal(duplicate.body.message, 'An account with this email already exists.')

  const cast = handle({
    name: 'CastError',
    path: '_id',
    message: 'raw cast details',
  })
  assert.equal(cast.statusCode, 400)
  assert.equal(cast.body.message, 'Invalid value for _id field.')
  assert.equal(JSON.stringify(cast.body).includes('raw cast details'), false)
})
