import type {KnipConfig} from 'knip'

export default {
  project: ['src/**/*.ts', 'test/**/*.ts'],
  ignoreBinaries: ['aubr'],
  entry: ['src/index.ts', 'src/cli.ts'],
} satisfies KnipConfig
