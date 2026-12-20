import { copyFileSync, mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'
import type { Plugin } from 'vite'

const require = createRequire(import.meta.url)
const packages = resolve(__dirname, '../../packages')

const alias = {
  '@orbit/ui-theme/styles/base.css': resolve(packages, 'ui-theme/src/styles/base.css'),
  '@orbit/ui-theme/fonts': resolve(packages, 'ui-theme/src/fonts.ts'),
  '@orbit/ui-theme/tokens': resolve(packages, 'ui-theme/src/tokens.ts'),
  '@orbit/ui-theme': resolve(packages, 'ui-theme/src/index.ts'),
  '@orbit/ipc-contract': resolve(packages, 'ipc-contract/src/index.ts'),
  '@orbit/adblock': resolve(packages, 'adblock/src/index.ts'),
  '@orbit/core': resolve(packages, 'core/src/index.ts'),
  '@orbit/shared': resolve(packages, 'shared/src/index.ts'),
}

/** sql.js ships its wasm next to the JS; copy it beside the main bundle. */
function copySqlWasm(): Plugin {
  let outDir = ''
  return {
    name: 'orbit-copy-sql-wasm',
    apply: 'build',
    configResolved(config) {
      outDir = resolve(__dirname, config.build.outDir)
    },
    writeBundle() {
      const source = require.resolve('sql.js/dist/sql-wasm.wasm')
      mkdirSync(outDir, { recursive: true })
      copyFileSync(source, resolve(outDir, 'sql-wasm.wasm'))
    },
  }
}

/** Workspace packages ship TypeScript source, so they must be bundled, not externalised. */
const bundleWorkspace = ['@orbit/shared', '@orbit/ipc-contract', '@orbit/ui-theme', '@orbit/adblock', '@orbit/core']

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin({ exclude: bundleWorkspace }), copySqlWasm()],
    resolve: { alias },
    build: {
      rollupOptions: { input: resolve(__dirname, 'src/main/index.ts') },
    },
  },
  preload: {
    plugins: [externalizeDepsPlugin({ exclude: bundleWorkspace })],
    resolve: { alias },
    build: {
      rollupOptions: { input: resolve(__dirname, 'src/preload/index.ts') },
    },
  },
  renderer: {
    root: resolve(__dirname, 'src/renderer'),
    plugins: [react()],
    resolve: { alias },
    build: {
      rollupOptions: { input: resolve(__dirname, 'src/renderer/index.html') },
    },
  },
})
