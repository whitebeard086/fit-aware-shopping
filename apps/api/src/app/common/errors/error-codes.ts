export const ErrorCodes = {
  VALIDATION_FAILED: 'VALIDATION_FAILED',
  UNPARSEABLE_CHART: 'UNPARSEABLE_CHART',
  EMAIL_TAKEN: 'EMAIL_TAKEN',
  INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
  PROFILE_NOT_FOUND: 'PROFILE_NOT_FOUND',
  NOT_OWNER: 'NOT_OWNER',
  /** 401 — fitProfileId on evaluate arrived without a verified user (D-06 service gate). */
  AUTH_REQUIRED: 'AUTH_REQUIRED',
  /** 429 — brute-force lockout OR rate-limit exceeded (D-01/D-02). */
  RATE_LIMITED: 'RATE_LIMITED',
  /** 401 — consumed refresh token replayed (denylist hit, D-01, plan 07-02). */
  TOKEN_REVOKED: 'TOKEN_REVOKED',
  /** 404 — job id unknown or fully evicted (R011 SC3). */
  JOB_NOT_FOUND: 'JOB_NOT_FOUND',
} as const;
