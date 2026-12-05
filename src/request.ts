import {AbortedError, errorFromBody, HackerTargetError, NotFoundError, TimeoutError, TransportError} from './errors.js'

export type Quota = {
  /** The daily allowance for this tool, from `X-API-Quota`. */
  quota?: number
  /** Calls already spent today, from `X-API-Count`. */
  count?: number
  /** Extra boosted allowance, from `X-API-Boost`. */
  boost?: number
}

export type ToolResult = {
  /** The tool queried. */
  tool: string
  /** The raw response body, trimmed of trailing whitespace. */
  raw: string
  /** Remaining-quota headers, when the API sent them. */
  quota: Quota
}

export type RequestSettings = {
  baseUrl: string
  apiKey?: string
  timeoutMs: number
  retries: number
  retryDelayMs: number
  fetch: typeof globalThis.fetch
  signal?: AbortSignal
  userAgent: string
}

export const sleep = async (ms: number, signal?: AbortSignal): Promise<void> =>
  new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new AbortedError({cause: signal.reason}))
      return
    }

    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, ms)

    const onAbort = () => {
      clearTimeout(timer)
      reject(new AbortedError({cause: signal?.reason}))
    }

    signal?.addEventListener('abort', onAbort, {once: true})
  })

const readQuota = (headers: Headers): Quota => {
  const read = (name: string): number | undefined => {
    const value = headers.get(name)
    if (value === null || value.trim() === '') {
      return undefined
    }

    const parsed = Number(value)
    return Number.isNaN(parsed) ? undefined : parsed
  }

  return {quota: read('x-api-quota'), count: read('x-api-count'), boost: read('x-api-boost')}
}

export const createRequester = (settings: RequestSettings) => {
  const run = async (tool: string, parameters: Record<string, string | undefined>): Promise<ToolResult> => {
    const url = new URL(`${tool}/`, settings.baseUrl.endsWith('/') ? settings.baseUrl : `${settings.baseUrl}/`)
    if (settings.apiKey) {
      url.searchParams.set('apikey', settings.apiKey)
    }

    for (const [name, value] of Object.entries(parameters)) {
      if (value !== undefined && value !== '') {
        url.searchParams.set(name, value)
      }
    }

    // GET lookups are safe to repeat; a transport blip should not surface.
    const attempts = settings.retries + 1
    let lastError: unknown

    for (let attempt = 0; attempt < attempts; attempt++) {
      if (attempt > 0) {
        await sleep(settings.retryDelayMs * attempt, settings.signal)
      }

      const timeout = AbortSignal.timeout(settings.timeoutMs)
      const signal = settings.signal ? AbortSignal.any([settings.signal, timeout]) : timeout

      try {
        const response = await settings.fetch(url, {
          signal,
          headers: {'user-agent': settings.userAgent, accept: 'text/plain'},
        })

        if (response.status === 404) {
          const body = await response.text()
          throw new NotFoundError({tool, body: body.trim()})
        }

        if (!response.ok) {
          throw new TransportError(`HackerTarget returned HTTP ${response.status}.`)
        }

        if (settings.signal?.aborted) {
          throw new AbortedError({cause: settings.signal.reason})
        }

        const text = await response.text()
        const raw = text.trimEnd()
        const apiError = errorFromBody(raw, tool)
        if (apiError) {
          throw apiError
        }

        return {tool, raw, quota: readQuota(response.headers)}
      } catch (error) {
        if (error instanceof AbortedError) {
          throw error
        }

        if (settings.signal?.aborted) {
          throw new AbortedError({cause: settings.signal.reason})
        }

        // The API's own errors (bad input, quota, no records, 404) are terminal.
        // Only transport and timeout are worth another attempt.
        if (error instanceof HackerTargetError && error.code !== 'transport' && error.code !== 'timeout') {
          throw error
        }

        if (timeout.aborted) {
          lastError = new TimeoutError({cause: error, tool})
        } else if (error instanceof TransportError) {
          lastError = error
        } else {
          lastError = new TransportError((error as Error).message, {cause: error, tool})
        }
      }
    }

    throw lastError
  }

  return run
}
