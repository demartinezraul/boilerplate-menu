export type ErrorCode =
  | 'INVALID_REQUEST'
  | 'PAYLOAD_TOO_LARGE'
  | 'UNSUPPORTED_MEDIA_TYPE'
  | 'NOT_FOUND'
  | 'PARENT_NOT_FOUND'
  | 'MENU_NOT_FOUND'
  | 'MENU_NAME_ALREADY_EXISTS'
  | 'MENU_HAS_CHILDREN'
  | 'INTERNAL_ERROR'

export class AppError extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode,
    message: string,
  ) {
    super(message)
  }
}
