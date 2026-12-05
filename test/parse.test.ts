import {describe, expect, it} from 'vitest'
import {
  parseAsLookup,
  parseDnsLookup,
  parseGeoIp,
  parseHostSearch,
  parseKeyValue,
  parseLines,
  parseReverseDns,
} from '../src/parse.js'

describe('parseDnsLookup', () => {
  const body = ['A : 172.66.147.243', 'AAAA : 2606:4700:10::6814:179a', 'MX : 0 .', 'TXT : v=spf1 -all'].join('\n')

  it('splits each line into type and value', () => {
    expect(parseDnsLookup(body)).toEqual([
      {type: 'A', value: '172.66.147.243'},
      {type: 'AAAA', value: '2606:4700:10::6814:179a'},
      {type: 'MX', value: '0 .'},
      {type: 'TXT', value: 'v=spf1 -all'},
    ])
  })

  it('keeps colons inside the value (IPv6)', () => {
    const [, aaaa] = parseDnsLookup(body)
    expect(aaaa?.value).toBe('2606:4700:10::6814:179a')
  })

  it('skips a line with no colon', () => {
    expect(parseDnsLookup('garbage line\nA : 1.2.3.4')).toEqual([{type: 'A', value: '1.2.3.4'}])
  })
})

describe('parseHostSearch', () => {
  it('splits host,ip pairs', () => {
    const body = 'example.com,172.66.147.243\nwww.example.com,104.20.23.154'
    expect(parseHostSearch(body)).toEqual([
      {host: 'example.com', ip: '172.66.147.243'},
      {host: 'www.example.com', ip: '104.20.23.154'},
    ])
  })

  it('skips a line with no comma', () => {
    expect(parseHostSearch('example.com,1.2.3.4\nno-comma-here')).toEqual([{host: 'example.com', ip: '1.2.3.4'}])
  })
})

describe('parseAsLookup', () => {
  it('keeps a comma inside the quoted owner name whole', () => {
    // A naive split(',') would cut "CLOUDFLARENET, US" into two fields.
    const body = '"1.1.1.1","13335","1.1.1.0/24","CLOUDFLARENET, US"'
    expect(parseAsLookup(body)).toEqual({
      ip: '1.1.1.1',
      asn: '13335',
      range: '1.1.1.0/24',
      name: 'CLOUDFLARENET, US',
    })
  })
})

describe('parseGeoIp', () => {
  const body = ['IP: 1.1.1.1', 'Country: None', 'State: N/A', 'City: None', 'Latitude: None', 'Longitude: None'].join(
    '\n',
  )

  it('pulls the IP out and keeps the raw fields', () => {
    const geo = parseGeoIp(body)
    expect(geo.ip).toBe('1.1.1.1')
    expect(geo.fields.Country).toBe('None')
  })

  it('maps placeholder values (None, N/A) to undefined', () => {
    const geo = parseGeoIp(body)
    expect(geo.country).toBeUndefined()
    expect(geo.state).toBeUndefined()
  })

  it('keeps a real value', () => {
    const geo = parseGeoIp('IP: 8.8.8.8\nCountry: United States\nCity: Mountain View')
    expect(geo.country).toBe('United States')
    expect(geo.city).toBe('Mountain View')
  })
})

describe('parseReverseDns', () => {
  it('splits ip and host on whitespace', () => {
    expect(parseReverseDns('1.1.1.1 one.one.one.one')).toEqual([{ip: '1.1.1.1', host: 'one.one.one.one'}])
  })
})

describe('parseKeyValue', () => {
  it('parses "Key = Value" lines with padding', () => {
    const body = 'Address       = 1.1.1.1\nNetmask       = 255.255.255.0 = 24'
    const fields = parseKeyValue(body)
    expect(fields.Address).toBe('1.1.1.1')
    // The value keeps everything after the first "=".
    expect(fields.Netmask).toBe('255.255.255.0 = 24')
  })
})

describe('parseLines', () => {
  it('trims and drops blank lines', () => {
    expect(parseLines('  a.com \n\n  b.com\n')).toEqual(['a.com', 'b.com'])
  })
})
