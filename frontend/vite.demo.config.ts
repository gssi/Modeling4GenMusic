import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// The static demo of the studio: a page of its own that needs no backend. The calls to the API are
// answered in the page from experiment/demo/snapshot.json, served as it is. Relative paths
// everywhere, so that the demo works under whatever path it is published at.
export default defineConfig({
  plugins: [react()],
  base: './',
  publicDir: '../experiment/demo',
  build: {
    outDir: 'dist-demo',
    emptyOutDir: true,
    rollupOptions: { input: 'demo.html' },
  },
})
