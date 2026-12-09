import { defineConfig } from 'tsup';

export default defineConfig({
  entry: {
    cli: 'src/cli/index.ts',
  },
  format: ['esm'],
  target: 'node22',
  platform: 'node',
  clean: true,
  sourcemap: true,
  dts: false,
  splitting: false,
  shims: false,
  external: ['node:sqlite'],
  banner: {
    js: '#!/usr/bin/env node',
  },
});
