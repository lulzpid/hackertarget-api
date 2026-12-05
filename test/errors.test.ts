import {describe, expect, it} from 'vitest'
import {ApiError, errorFromBody, InvalidInputError, NoRecordsError, QuotaExceededError} from '../src/errors.js'

describe('errorFromBody', () => {
  it('maps the invalid-input sentinel', () => {
    const error = errorFromBody('error input invalid - enter IP or Hostname')
    expect(error).toBeInstanceOf(InvalidInputError)
    expect(error?.code).toBe('invalid_input')
  })

  it('maps the quota sentinel', () => {
    const error = errorFromBody('API count exceeded - Increase Quota with Membership')
    expect(error).toBeInstanceOf(QuotaExceededError)
  })

  it('maps a no-records error', () => {
    expect(errorFromBody('error no DNS A records found')).toBeInstanceOf(NoRecordsError)
    expect(errorFromBody('error check your search parameter')).toBeInstanceOf(NoRecordsError)
  })

  it('falls back to a generic ApiError for an unknown leading-error body', () => {
    const error = errorFromBody('error something unheard of happened')
    expect(error).toBeInstanceOf(ApiError)
    expect(error?.body).toBe('error something unheard of happened')
  })

  it('returns undefined for a normal DNS result', () => {
    expect(errorFromBody('A : 1.2.3.4')).toBeUndefined()
  })

  it('does not flag an HTTP header dump that merely contains words', () => {
    // Httpheaders output is a normal result; only a leading "error" means failure.
    const headers = 'HTTP/1.1 200 OK\nServer: nginx\nX-Thing: no error here'
    expect(errorFromBody(headers)).toBeUndefined()
  })

  it('carries the tool name through', () => {
    expect(errorFromBody('error input invalid', 'dnslookup')?.tool).toBe('dnslookup')
  })
})
