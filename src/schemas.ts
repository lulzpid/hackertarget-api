import {z} from 'zod'

export const dnsRecord = z.object({
  type: z.string(),
  value: z.string(),
})

export const reverseDnsEntry = z.object({
  ip: z.string(),
  host: z.string(),
})

export const hostSearchEntry = z.object({
  host: z.string(),
  ip: z.string(),
})

export const asnInfo = z.object({
  ip: z.string(),
  asn: z.string(),
  range: z.string(),
  name: z.string(),
})

export const geoIp = z.object({
  ip: z.string(),
  country: z.string().optional(),
  state: z.string().optional(),
  city: z.string().optional(),
  latitude: z.string().optional(),
  longitude: z.string().optional(),
  fields: z.record(z.string(), z.string()),
})

export type DnsRecord = z.infer<typeof dnsRecord>
export type ReverseDnsEntry = z.infer<typeof reverseDnsEntry>
export type HostSearchEntry = z.infer<typeof hostSearchEntry>
export type AsnInfo = z.infer<typeof asnInfo>
export type GeoIp = z.infer<typeof geoIp>
