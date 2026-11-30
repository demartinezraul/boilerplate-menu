import { ErrorRequestHandler, RequestHandler } from 'express'
import { mongo } from 'mongoose'
import { ValidationError } from 'yup'
import { AppError } from '../errors/app-error'

export const notFound: RequestHandler = () => {
  throw new AppError(404, 'NOT_FOUND', 'Route not found.')
}

export const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
  const { status, code, message } = toAppError(error)
  res.status(status).json({ error: { code, message } })
}

function toAppError(error: unknown): AppError {
  if (error instanceof AppError) return error
  if (error instanceof ValidationError) {
    return new AppError(400, 'INVALID_REQUEST', error.errors.join('; '))
  }
  if (isBodyParserError(error, 'entity.parse.failed')) {
    return new AppError(400, 'INVALID_REQUEST', 'Request body is not valid JSON.')
  }
  if (isBodyParserError(error, 'entity.too.large')) {
    return new AppError(413, 'PAYLOAD_TOO_LARGE', 'Request body is too large.')
  }
  if (
    isBodyParserError(error, 'charset.unsupported') ||
    isBodyParserError(error, 'encoding.unsupported')
  ) {
    return new AppError(
      415,
      'UNSUPPORTED_MEDIA_TYPE',
      'Unsupported request body charset or content encoding.',
    )
  }
  if (error instanceof mongo.MongoServerError && error.code === 11000) {
    return new AppError(
      409,
      'MENU_NAME_ALREADY_EXISTS',
      'A menu item with this name already exists.',
    )
  }

  console.error('Unhandled error', error)
  return new AppError(500, 'INTERNAL_ERROR', 'An unexpected error occurred.')
}

function isBodyParserError(error: unknown, type: string): boolean {
  return (
    typeof error === 'object' && error !== null && 'type' in error && error.type === type
  )
}
