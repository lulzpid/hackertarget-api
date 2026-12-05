// Error taxonomy. The API signals failure in the response body, not the HTTP
// status: a plain line that begins with "error", or the quota sentinel. Each is
// mapped onto a named class so callers can branch on `code`.

export type HackerTargetErrorCode =
  'invalid_input' | 'quota_exceeded' | 'no_records' | 'not_found' | 'api_error' | 'transport' | 'timeout' | 'aborted'

export type HackerTargetErrorOptions = {
  tool?: string
  body?: string
  cause?: unknown
}

/** Base class for every failure raised by this library. */
export class HackerTargetError extends Error {
  readonly code: HackerTargetErrorCode
  readonly tool?: string
  readonly body?: string

  constructor(code: HackerTargetErrorCode, message: string, options: HackerTargetErrorOptions = {}) {
    super(message, {cause: options.cause})
    this.name = new.target.name
    this.code = code
    this.tool = options.tool
    this.body = options.body
  }
}

/** The target was missing or not a valid IP or hostname. */
export class InvalidInputError extends HackerTargetError {
  constructor(options: HackerTargetErrorOptions = {}) {
    super('invalid_input', 'HackerTarget rejected the target: enter a valid IP or hostname.', options)
  }
}

/** The free daily quota for this tool (or IP) is spent. Add an API key or wait. */
export class QuotaExceededError extends HackerTargetError {
  constructor(options: HackerTargetErrorOptions = {}) {
    super('quota_exceeded', 'HackerTarget API quota exceeded. Add an API key or wait for the daily reset.', options)
  }
}

/** The tool ran but found nothing for the target. */
export class NoRecordsError extends HackerTargetError {
  constructor(options: HackerTargetErrorOptions = {}) {
    super('no_records', 'HackerTarget found no records for that target.', options)
  }
}

/** The tool name is not an API endpoint (HTTP 404). */
export class NotFoundError extends HackerTargetError {
  constructor(options: HackerTargetErrorOptions = {}) {
    super('not_found', 'HackerTarget has no such tool endpoint.', options)
  }
}

/** Any other error the API returned in the body. */
export class ApiError extends HackerTargetError {
  constructor(message: string, options: HackerTargetErrorOptions = {}) {
    super('api_error', message, options)
  }
}

/** The request never completed: DNS, TLS, socket, unexpected HTTP status. */
export class TransportError extends HackerTargetError {
  constructor(message: string, options: HackerTargetErrorOptions = {}) {
    super('transport', message, options)
  }
}

/** The request exceeded `timeoutMs`. */
export class TimeoutError extends HackerTargetError {
  constructor(options: HackerTargetErrorOptions = {}) {
    super('timeout', 'HackerTarget request timed out.', options)
  }
}

/** The caller aborted via `signal`. */
export class AbortedError extends HackerTargetError {
  constructor(options: HackerTargetErrorOptions = {}) {
    super('aborted', 'HackerTarget request aborted.', options)
  }
}

// The API's error bodies are a single line. Match the known sentinels first, then
// treat any remaining leading-"error" body as a generic ApiError.
const QUOTA = /api count exceeded|quota/iv
const INVALID = /input (?:invalid|must)|enter (?:an? )?(?:ip|hostname)|invalid (?:ip|hostname|input)/iv
const NO_RECORDS = /no .*records|not found|check your search/iv

/**
 Classifies an API response body. Returns a typed error when the body is one of
 the API's error sentinels, or `undefined` when the body is a normal result.
 */
export const errorFromBody = (body: string, tool?: string): HackerTargetError | undefined => {
  const trimmed = body.trim()
  const options: HackerTargetErrorOptions = {tool, body: trimmed}

  if (QUOTA.test(trimmed)) {
    return new QuotaExceededError(options)
  }

  // Only a body that starts with "error" is a failure; a result line may contain
  // the word elsewhere (an HTTP header dump, a WHOIS record).
  if (!/^error\b/iv.test(trimmed)) {
    return undefined
  }

  if (INVALID.test(trimmed)) {
    return new InvalidInputError(options)
  }

  if (NO_RECORDS.test(trimmed)) {
    return new NoRecordsError(options)
  }

  return new ApiError(`HackerTarget error: ${trimmed}`, options)
}
