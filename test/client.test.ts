import {describe, expect, it, vi} from 'vitest'
import {HackerTargetClient} from '../src/client.js'
import {AbortedError, InvalidInputError, NotFoundError, QuotaExceededError, TransportError} from '../src/errors.js'

const reply = (body: string, init: {status?: number; headers?: Record<string, string>} = {}) =>
  new Response(body, {status: init.status ?? 200, headers: init.headers})

// A fetch stub that returns the given replies in order, recording the URLs it saw.
const stubFetch = (...replies: Response[]) => {
  const calls: string[] = []
  let index = 0
  const fetch = vi.fn(async (input: string | URL | Request) => {
    calls.push(String(input))
    const response = replies[Math.min(index, replies.length - 1)]
    index++
    return response!
  })
  return {fetch: fetch as unknown as typeof globalThis.fetch, calls}
}

describe('HackerTargetClient', () => {
  it('parses a dnslookup result and reads the quota headers', async () => {
    const {fetch, calls} = stubFetch(
      reply('A : 1.2.3.4\nMX : 0 .', {headers: {'x-api-quota': '50', 'x-api-count': '3'}}),
    )
    const client = new HackerTargetClient({fetch})

    const result = await client.dnsLookup('example.com')

    expect(result.data).toEqual([
      {type: 'A', value: '1.2.3.4'},
      {type: 'MX', value: '0 .'},
    ])
    expect(result.quota).toEqual({quota: 50, count: 3, boost: undefined})
    expect(calls[0]).toBe('https://api.hackertarget.com/dnslookup/?q=example.com')
  })

  it('sends the api key when one is given', async () => {
    const {fetch, calls} = stubFetch(reply('A : 1.2.3.4'))
    const client = new HackerTargetClient({fetch, apiKey: 'secret-key'})

    await client.dnsLookup('example.com')

    expect(calls[0]).toContain('apikey=secret-key')
  })

  it('throws QuotaExceededError on the quota sentinel body', async () => {
    const {fetch} = stubFetch(reply('API count exceeded - Increase Quota with Membership'))
    const client = new HackerTargetClient({fetch})

    await expect(client.dnsLookup('example.com')).rejects.toBeInstanceOf(QuotaExceededError)
  })

  it('throws NotFoundError on HTTP 404', async () => {
    const {fetch} = stubFetch(reply('<!doctype html><title>404 Not Found</title>', {status: 404}))
    const client = new HackerTargetClient({fetch})

    await expect(client.run('bogustool', 'example.com')).rejects.toBeInstanceOf(NotFoundError)
  })

  it('rejects an empty target without making a request', async () => {
    const {fetch, calls} = stubFetch(reply('unused'))
    const client = new HackerTargetClient({fetch})

    await expect(client.dnsLookup(' '.repeat(3))).rejects.toBeInstanceOf(InvalidInputError)
    expect(calls).toHaveLength(0)
  })

  it('retries a transport failure, then succeeds', async () => {
    const calls: string[] = []
    const fetch = vi.fn(async (input: string | URL | Request) => {
      calls.push(String(input))
      if (calls.length === 1) {
        throw new TypeError('network down')
      }

      return reply('A : 1.2.3.4')
    })
    const client = new HackerTargetClient({
      fetch: fetch as unknown as typeof globalThis.fetch,
      retries: 1,
      retryDelayMs: 0,
    })

    const result = await client.dnsLookup('example.com')

    expect(result.data).toEqual([{type: 'A', value: '1.2.3.4'}])
    expect(calls).toHaveLength(2)
  })

  it('gives up after exhausting retries with a TransportError', async () => {
    const fetch = vi.fn(async () => {
      throw new TypeError('network down')
    })
    const client = new HackerTargetClient({
      fetch: fetch as unknown as typeof globalThis.fetch,
      retries: 1,
      retryDelayMs: 0,
    })

    await expect(client.dnsLookup('example.com')).rejects.toBeInstanceOf(TransportError)
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('does not retry a terminal API error', async () => {
    const fetch = vi.fn(async () => reply('error input invalid - enter IP or Hostname'))
    const client = new HackerTargetClient({
      fetch: fetch as unknown as typeof globalThis.fetch,
      retries: 3,
      retryDelayMs: 0,
    })

    await expect(client.dnsLookup('example.com')).rejects.toBeInstanceOf(InvalidInputError)
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('aborts when the signal is already aborted', async () => {
    const {fetch} = stubFetch(reply('A : 1.2.3.4'))
    const client = new HackerTargetClient({fetch, signal: AbortSignal.abort()})

    await expect(client.dnsLookup('example.com')).rejects.toBeInstanceOf(AbortedError)
  })
})
