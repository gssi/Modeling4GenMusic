import { readFileSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { singleFile } from './vite.singlefile.ts'

const SNAPSHOT = '../experiment/demo/snapshot.json'

// The static demo of the studio: a page of its own that needs no backend. The calls to the API are
// answered in the page from experiment/demo/snapshot.json. The build is a single index.html with
// everything in it, the snapshot included, so that the demo works wherever that file is put, even
// in a sandboxed frame; the preview reads the snapshot as a file instead.
export default defineConfig(({ command }) => ({
  plugins: [react(), singleFile({ __SNAPSHOT__: () => JSON.parse(readFileSync(SNAPSHOT, 'utf8')) })],
  base: './',
  publicDir: command === 'serve' ? '../experiment/demo' : false,
  build: {
    outDir: 'dist-demo',
    emptyOutDir: true,
    rollupOptions: { input: 'demo.html' },
  },
}))
