import {InvalidInputError} from './errors.js'
import {
  parseAsLookup,
  parseDnsLookup,
  parseGeoIp,
  parseHostSearch,
  parseKeyValue,
  parseLines,
  parseReverseDns,
} from './parse.js'
import {createRequester, type Quota, type ToolResult} from './request.js'
import type {AsnInfo, DnsRecord, GeoIp, HostSearchEntry, ReverseDnsEntry} from './schemas.js'

export const DEFAULT_BASE_URL = 'https://api.hackertarget.com/'
const PACKAGE = '@nicoandmee/hackertarget'

export type HackerTargetClientOptions = {
  /** API key. Lifts the anonymous per-IP quota. Falls back to `HACKERTARGET_API_KEY`. */
  apiKey?: string
  /** Override the API base URL. */
  baseUrl?: string
  /** Per-request timeout in milliseconds. Default 30000. */
  timeoutMs?: number
  /** Retries on transport or timeout failures. Default 2. */
  retries?: number
  /** Base backoff between retries in milliseconds; multiplied by the attempt. Default 500. */
  retryDelayMs?: number
  /** Injectable fetch, for tests. Defaults to the global. */
  fetch?: typeof globalThis.fetch
  /** Aborts every request made through this client. */
  signal?: AbortSignal
}

/** A parsed tool result, carrying the raw body and quota headers alongside the data. */
export type Parsed<T> = {
  data: T
  raw: string
  quota: Quota
}

const assertTarget = (target: string, tool: string): string => {
  if (typeof target !== 'string' || target.trim() === '') {
    throw new InvalidInputError({tool})
  }

  return target.trim()
}

/**
 Client for the HackerTarget IP tools API (api.hackertarget.com).

 @example
 const client = new HackerTargetClient()
 const records = await client.dnsLookup('example.com')
 console.log(records.data) // [{type: 'A', value: '…'}, …]
 */
export class HackerTargetClient {
  readonly #run: ReturnType<typeof createRequester>

  constructor(options: HackerTargetClientOptions = {}) {
    this.#run = createRequester({
      baseUrl: options.baseUrl ?? DEFAULT_BASE_URL,
      apiKey: options.apiKey ?? process.env.HACKERTARGET_API_KEY,
      timeoutMs: options.timeoutMs ?? 30_000,
      retries: options.retries ?? 2,
      retryDelayMs: options.retryDelayMs ?? 500,
      fetch: options.fetch ?? globalThis.fetch,
      signal: options.signal,
      userAgent: `${PACKAGE} (+https://git.sr.ht/~nicoandmee/hackertarget-api)`,
    })
  }

  /**
   Runs any API tool and returns the raw text result. The escape hatch for tools
   this client has no named method for, and the base every named method builds on.
   */
  async run(tool: string, target: string): Promise<ToolResult> {
    return this.#run(tool, {q: assertTarget(target, tool)})
  }

  async #parsed<T>(tool: string, target: string, parse: (body: string) => T): Promise<Parsed<T>> {
    const result = await this.run(tool, target)
    return {data: parse(result.raw), raw: result.raw, quota: result.quota}
  }

  /** DNS records for a host (`dnslookup`). */
  async dnsLookup(target: string): Promise<Parsed<DnsRecord[]>> {
    return this.#parsed('dnslookup', target, parseDnsLookup)
  }

  /** Reverse DNS for an IP or range (`reversedns`). */
  async reverseDns(target: string): Promise<Parsed<ReverseDnsEntry[]>> {
    return this.#parsed('reversedns', target, parseReverseDns)
  }

  /** Subdomains and their IPs for a domain (`hostsearch`). */
  async hostSearch(target: string): Promise<Parsed<HostSearchEntry[]>> {
    return this.#parsed('hostsearch', target, parseHostSearch)
  }

  /** Other hostnames sharing an IP (`reverseiplookup`). */
  async reverseIpLookup(target: string): Promise<Parsed<string[]>> {
    return this.#parsed('reverseiplookup', target, parseLines)
  }

  /** ASN, network range and owner for an IP (`aslookup`). */
  async asLookup(target: string): Promise<Parsed<AsnInfo>> {
    return this.#parsed('aslookup', target, parseAsLookup)
  }

  /** GeoIP location for an IP (`geoip`). */
  async geoIp(target: string): Promise<Parsed<GeoIp>> {
    return this.#parsed('geoip', target, parseGeoIp)
  }

  /** Outbound links found on a page (`pagelinks`). */
  async pageLinks(target: string): Promise<Parsed<string[]>> {
    return this.#parsed('pagelinks', target, parseLines)
  }

  /** Subnet calculation for an IP or CIDR (`subnetcalc`). */
  async subnetCalc(target: string): Promise<Parsed<Record<string, string>>> {
    return this.#parsed('subnetcalc', target, parseKeyValue)
  }

  /** Raw HTTP response headers for a URL or host (`httpheaders`). */
  async httpHeaders(target: string): Promise<ToolResult> {
    return this.run('httpheaders', target)
  }

  /** WHOIS record (`whois`). Returns raw text. */
  async whois(target: string): Promise<ToolResult> {
    return this.run('whois', target)
  }

  /** Basic nmap port scan (`nmap`). Returns raw text; may need an API key. */
  async nmap(target: string): Promise<ToolResult> {
    return this.run('nmap', target)
  }

  /** Traceroute via `mtr` (`mtr`). Returns raw text. */
  async mtr(target: string): Promise<ToolResult> {
    return this.run('mtr', target)
  }

  /** Ping via `nping` (`nping`). Returns raw text. */
  async nping(target: string): Promise<ToolResult> {
    return this.run('nping', target)
  }

  /** DNS zone-transfer attempt (`zonetransfer`). Returns raw text. */
  async zoneTransfer(target: string): Promise<ToolResult> {
    return this.run('zonetransfer', target)
  }
}
