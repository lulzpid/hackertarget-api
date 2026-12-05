# hackertarget-api

![hackertarget-api](assets/hero.png)

Typed Node.js client and CLI for the [HackerTarget](https://hackertarget.com) IP tools API (`api.hackertarget.com`).

HackerTarget exposes a set of recon and network tools over a plain GET API: DNS lookups, host and
reverse-IP search, ASN and GeoIP data, HTTP headers, nmap and more. Each tool answers with plain
text. This package wraps that surface with typed methods, parses the structured tools into real
objects, reads the quota headers, and maps the API's error sentinels onto named error classes. It
ships a `htarget-api` CLI built on the same client.

## Install

```sh
aube add @nicoandmee/hackertarget-api
```

The package sits on a private registry, so installing needs a token in `~/.npmrc-auth`; see the
comment in `.npmrc`. Node 22+. ESM only.

## Usage

```ts
import {HackerTargetClient, QuotaExceededError} from '@nicoandmee/hackertarget-api'

const client = new HackerTargetClient() // or: new HackerTargetClient({apiKey})

const dns = await client.dnsLookup('example.com')
console.log(dns.data) // [{type: 'A', value: '…'}, {type: 'MX', value: '0 .'}, …]

try {
  const hosts = await client.hostSearch('example.com')
  console.log(hosts.data) // [{host: 'www.example.com', ip: '…'}, …]
  console.log(hosts.quota) // {quota: 50, count: 7, boost: 0}
} catch (error) {
  if (error instanceof QuotaExceededError) {
    // Add an API key or wait for the daily reset.
  }

  throw error
}
```

The key defaults to `HACKERTARGET_API_KEY`, so `new HackerTargetClient()` works with the environment
set, and the API also works with no key at a lower free quota. Bootstrap a `.env` with
`node --env-file=.env` (see `.env.example`).

Every method returns `{data, raw, quota}`: `data` is the parsed result, `raw` is the untouched
response body, and `quota` holds the `X-API-*` header values. Raw-text tools (`httpHeaders`, `whois`,
`nmap`, `mtr`, `nping`, `zoneTransfer`) return `{tool, raw, quota}` without a `data` field.

## CLI

```sh
htarget-api dnslookup example.com
htarget-api hostsearch example.com --json
htarget-api geoip 1.1.1.1
htarget-api whois example.com --key "$HACKERTARGET_API_KEY"
```

`--json` prints the parsed result for structured tools; otherwise the raw body is printed. The quota
line goes to stderr. Exit code `2` means the quota is spent, `1` any other error.

## API

| Method                    | Tool              | Returns                                           |
| ------------------------- | ----------------- | ------------------------------------------------- |
| `dnsLookup(target)`       | `dnslookup`       | `DnsRecord[]` — `{type, value}`                   |
| `reverseDns(target)`      | `reversedns`      | `ReverseDnsEntry[]` — `{ip, host}`                |
| `hostSearch(target)`      | `hostsearch`      | `HostSearchEntry[]` — `{host, ip}`                |
| `reverseIpLookup(target)` | `reverseiplookup` | `string[]` — hostnames sharing the IP             |
| `asLookup(target)`        | `aslookup`        | `AsnInfo` — `{ip, asn, range, name}`              |
| `geoIp(target)`           | `geoip`           | `GeoIp` — common fields plus the raw `fields` map |
| `pageLinks(target)`       | `pagelinks`       | `string[]` — outbound links on the page           |
| `subnetCalc(target)`      | `subnetcalc`      | `Record<string, string>` — `Key = Value` lines    |
| `httpHeaders(target)`     | `httpheaders`     | raw text                                          |
| `whois(target)`           | `whois`           | raw text                                          |
| `nmap(target)`            | `nmap`            | raw text (may need an API key)                    |
| `mtr(target)`             | `mtr`             | raw text                                          |
| `nping(target)`           | `nping`           | raw text                                          |
| `zoneTransfer(target)`    | `zonetransfer`    | raw text                                          |
| `run(tool, target)`       | any               | raw text — the escape hatch for any tool          |

Client options: `apiKey`, `baseUrl`, `timeoutMs` (30s), `retries` (2, transport and timeout only),
`retryDelayMs`, `signal`, `fetch`.

## Errors

Everything thrown extends `HackerTargetError` and carries a `code`:

`invalid_input`, `quota_exceeded`, `no_records`, `not_found`, `api_error`, `transport`, `timeout`,
`aborted`.

The API signals failure in the body, not the HTTP status: a line that begins with `error`, or the
`API count exceeded` quota sentinel. Those are classified before any parser runs, so a parser never
sees an error body. Transport and timeout failures are retried; an API error (bad input, quota, no
records, 404) is terminal.

## Notes and limits

- The free tier is a per-IP daily quota (50 at the time of writing), reported in `X-API-Quota` /
  `X-API-Count`. An API key lifts it. `nmap`, `mtr` and the heavier tools may need a key.
- Responses are plain text, so the parsers are format-specific. `aslookup` is quoted CSV whose owner
  field can hold a comma (`"CLOUDFLARENET, US"`); the parser honours the quotes.
- `geoIp` maps the API's `None` / `N/A` placeholders to `undefined` on the named fields, and keeps
  everything under `fields`.
- `run(tool, target)` reaches any endpoint the named methods do not cover; an unknown tool returns
  HTTP 404, surfaced as `NotFoundError`.

## Development

```sh
aube install
aubr typecheck
aubr test
aubr build
```

`aubr test` is fully offline: `fetch` is injected and stubbed, so no API key or network is needed.

Releases go to the private Verdaccio registry: bump the version, then `aubr build && aube publish`
with a token in `~/.npmrc-auth`.

## Provenance

This is a ground-up TypeScript rewrite. The original `hackertarget` (circa 2019–2020) was a
puppeteer CLI that logged into a hackertarget.com account and drove the website's scan **forms** —
nmap, OpenVAS, Nikto, WordPress and others — with reports emailed out and filed to Google Drive by a
Zapier rule. That approach aged badly: the login moved behind anti-bot protection, puppeteer 1.x no
longer installs cleanly, and the Zapier/Drive/Firebase plumbing was personal and is long gone.

The rewrite drops the browser entirely and speaks to the documented `api.hackertarget.com` REST API,
which is the right tool for "give me the recon data for this host" and needs no login.

A sibling repo, [`hackertarget`](https://git.sr.ht/~nicoandmee/hackertarget), keeps the original
browser approach as a Playwright rewrite — use that one for the authenticated web-form scans (OpenVAS,
Nikto, WordPress) this API does not expose.

One note from the history: the 2019 repo briefly committed a Google Cloud service-account key
(`config/credential.json`) before deleting it. This rewrite shares no history with that repo and
contains no credentials; the old key should be treated as compromised and rotated.

## License

[MIT](LICENSE.md)
