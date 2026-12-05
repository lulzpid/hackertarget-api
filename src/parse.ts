// Pure parsers for the API's plain-text tool output. Each turns one tool's body
// into a typed shape. They never throw on an empty body; the requester maps the
// API's error sentinels before a parser ever sees the text.

import {
  asnInfo,
  dnsRecord,
  geoIp,
  hostSearchEntry,
  reverseDnsEntry,
  type AsnInfo,
  type DnsRecord,
  type GeoIp,
  type HostSearchEntry,
  type ReverseDnsEntry,
} from './schemas.js'

const lines = (body: string): string[] =>
  body
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0)

/** `dnslookup`: lines of `TYPE : value`. */
export const parseDnsLookup = (body: string): DnsRecord[] =>
  lines(body)
    .map((line) => {
      const index = line.indexOf(':')
      if (index === -1) {
        return undefined
      }

      return dnsRecord.parse({
        type: line.slice(0, index).trim(),
        value: line.slice(index + 1).trim(),
      })
    })
    .filter((record): record is DnsRecord => record !== undefined)

/** `reversedns`: lines of `IP hostname`. */
export const parseReverseDns = (body: string): ReverseDnsEntry[] =>
  lines(body)
    .map((line) => {
      const index = line.search(/\s/v)
      if (index === -1) {
        return undefined
      }

      return reverseDnsEntry.parse({
        ip: line.slice(0, index).trim(),
        host: line.slice(index + 1).trim(),
      })
    })
    .filter((entry): entry is ReverseDnsEntry => entry !== undefined)

/** `hostsearch`: lines of `host,ip`. */
export const parseHostSearch = (body: string): HostSearchEntry[] =>
  lines(body)
    .map((line) => {
      const comma = line.indexOf(',')
      if (comma === -1) {
        return undefined
      }

      return hostSearchEntry.parse({
        host: line.slice(0, comma).trim(),
        ip: line.slice(comma + 1).trim(),
      })
    })
    .filter((entry): entry is HostSearchEntry => entry !== undefined)

/** `reverseiplookup` / `pagelinks`: one value per line. */
export const parseLines = (body: string): string[] => lines(body)

/** Splits one quoted-CSV row, honouring commas inside the quotes. */
const splitCsvRow = (row: string): string[] => {
  const fields: string[] = []
  let current = ''
  let isInQuotes = false

  for (const char of row) {
    if (char === '"') {
      isInQuotes = !isInQuotes
    } else if (char === ',' && !isInQuotes) {
      fields.push(current)
      current = ''
    } else {
      current += char
    }
  }

  fields.push(current)
  return fields.map((field) => field.trim())
}

/** `aslookup`: one quoted-CSV row of `"ip","asn","range","name"`. */
export const parseAsLookup = (body: string): AsnInfo => {
  const row = lines(body)[0] ?? ''
  const [ip = '', asn = '', range = '', name = ''] = splitCsvRow(row)
  return asnInfo.parse({ip, asn, range, name})
}

/** Parses `Key<sep>Value` lines into an ordered record. */
const parseFields = (body: string, separator: string): Record<string, string> => {
  const fields: Record<string, string> = {}
  for (const line of lines(body)) {
    const index = line.indexOf(separator)
    if (index === -1) {
      continue
    }

    const key = line.slice(0, index).trim()
    if (key) {
      fields[key] = line.slice(index + separator.length).trim()
    }
  }

  return fields
}

const PLACEHOLDERS = new Set(['', 'None', 'N/A'])

const blank = (value: string | undefined): string | undefined =>
  value === undefined || PLACEHOLDERS.has(value) ? undefined : value

/** `geoip`: `Key: Value` lines, with the common fields pulled out. */
export const parseGeoIp = (body: string): GeoIp => {
  const fields = parseFields(body, ':')
  return geoIp.parse({
    ip: fields.IP ?? '',
    country: blank(fields.Country),
    state: blank(fields.State),
    city: blank(fields.City),
    latitude: blank(fields.Latitude),
    longitude: blank(fields.Longitude),
    fields,
  })
}

/** `subnetcalc`: `Key = Value` lines. */
export const parseKeyValue = (body: string): Record<string, string> => parseFields(body, '=')
