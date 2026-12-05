#!/usr/bin/env node
import {parseArgs} from 'node:util'
import {HackerTargetClient, type Parsed} from './client.js'
import {HackerTargetError} from './errors.js'
import type {ToolResult} from './request.js'

const TOOLS = [
  'dnslookup',
  'reversedns',
  'hostsearch',
  'reverseiplookup',
  'aslookup',
  'geoip',
  'pagelinks',
  'subnetcalc',
  'httpheaders',
  'whois',
  'nmap',
  'mtr',
  'nping',
  'zonetransfer',
] as const

type Tool = (typeof TOOLS)[number]

// Tools with a typed parser return {data, raw, quota}; the rest return raw text.
// Anything not listed here falls through to the generic raw `run`.
const PARSED: Partial<Record<Tool, (client: HackerTargetClient, target: string) => Promise<Parsed<unknown>>>> = {
  dnslookup: async (client, target) => client.dnsLookup(target),
  reversedns: async (client, target) => client.reverseDns(target),
  hostsearch: async (client, target) => client.hostSearch(target),
  reverseiplookup: async (client, target) => client.reverseIpLookup(target),
  aslookup: async (client, target) => client.asLookup(target),
  geoip: async (client, target) => client.geoIp(target),
  pagelinks: async (client, target) => client.pageLinks(target),
  subnetcalc: async (client, target) => client.subnetCalc(target),
}

const run = async (client: HackerTargetClient, tool: Tool, target: string): Promise<Parsed<unknown> | ToolResult> => {
  const parsed = PARSED[tool]
  return parsed ? parsed(client, target) : client.run(tool, target)
}

const HELP = `htarget-api — HackerTarget IP tools API client

Usage:
  htarget-api <tool> <target> [--json] [--key <apikey>]

Tools:
  ${TOOLS.join(', ')}

Options:
  --json         Print the parsed result as JSON (where the tool is structured).
  --key <key>    API key. Defaults to HACKERTARGET_API_KEY.
  -h, --help     Show this help.

Examples:
  htarget-api dnslookup example.com
  htarget-api hostsearch example.com --json
  htarget-api geoip 1.1.1.1
`

const main = async (argv: string[]): Promise<number> => {
  const {values, positionals} = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      json: {type: 'boolean', default: false},
      key: {type: 'string'},
      help: {type: 'boolean', short: 'h', default: false},
    },
  })

  if (values.help || positionals.length === 0) {
    process.stdout.write(HELP)
    return values.help ? 0 : 1
  }

  const [tool, target] = positionals
  if (!tool || !TOOLS.includes(tool as Tool)) {
    process.stderr.write(`Unknown tool: ${tool ?? '(none)'}\nRun 'htarget-api --help' for the list.\n`)
    return 1
  }

  if (!target) {
    process.stderr.write(`Missing target. Usage: htarget-api ${tool} <target>\n`)
    return 1
  }

  return execute(new HackerTargetClient({apiKey: values.key}), tool as Tool, target, values.json)
}

const execute = async (client: HackerTargetClient, tool: Tool, target: string, isJson: boolean): Promise<number> => {
  try {
    print(await run(client, tool, target), isJson)
    return 0
  } catch (error) {
    if (error instanceof HackerTargetError) {
      process.stderr.write(`${error.message}\n`)
      return error.code === 'quota_exceeded' ? 2 : 1
    }

    throw error
  }
}

const print = (result: Parsed<unknown> | ToolResult, isJson: boolean): void => {
  if (isJson && 'data' in result) {
    process.stdout.write(`${JSON.stringify(result.data, null, 2)}\n`)
  } else {
    process.stdout.write(`${result.raw}\n`)
  }

  const {count, quota} = result.quota
  if (count !== undefined && quota !== undefined) {
    process.stderr.write(`quota: ${count}/${quota} used today\n`)
  }
}

try {
  process.exitCode = await main(process.argv.slice(2))
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`)
  process.exitCode = 1
}
