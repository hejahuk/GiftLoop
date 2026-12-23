export type ErrorCode =
  | 'GL409'
  | 'UNAUTHENTICATED'
  | 'PERMISSION_DENIED'
  | 'INVALID_ARGUMENT'
  | 'RESOURCE_EXHAUSTED'
  | 'FAILED_PRECONDITION'
  | 'NOT_FOUND'

export class AppError extends Error {
  readonly code: ErrorCode

  constructor(message: string, code: ErrorCode = 'INVALID_ARGUMENT') {
    super(message)
    this.name = 'AppError'
    this.code = code
  }
}

export function isAppError(err: unknown): err is AppError {
  return err instanceof AppError
}
