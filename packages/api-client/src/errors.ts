/**
 * Structured error from the API. Mirrors the error response shape returned by
 * the NestJS AllExceptionsFilter — every error has a machine-readable `code`
 * and a human-readable `message`.
 */
export class ApiError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
  }
}

/**
 * Known API error codes — mirrors apps/api/src/app/common/errors/error-codes.ts.
 * Consumers match against these constants rather than raw strings.
 */
export const API_ERROR_CODES = {
  VALIDATION_FAILED: 'VALIDATION_FAILED',
  UNPARSEABLE_CHART: 'UNPARSEABLE_CHART',
  EMAIL_TAKEN: 'EMAIL_TAKEN',
  INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
  PROFILE_NOT_FOUND: 'PROFILE_NOT_FOUND',
  NOT_OWNER: 'NOT_OWNER',
  AUTH_REQUIRED: 'AUTH_REQUIRED',
} as const;
