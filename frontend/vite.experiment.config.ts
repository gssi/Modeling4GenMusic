import { readFileSync, readdirSync } from 'node:fs'
import { join, relative } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { singleFile } from './vite.singlefile.ts'

const CASES = '../experiment/cases'

/** Every file of the cases, as text, under its path from experiment/cases/ (`c1/case.json`). */
function caseFiles(): Record<string, string> {
  const paths = readdirSync(CASES, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && !entry.name.startsWith('.'))
    .map((entry) => join(entry.parentPath, entry.name))
    .sort()
  return Object.fromEntries(paths.map((path) => [relative(CASES, path).split('\\').join('/'), readFileSync(path, 'utf8')]))
}

// The static site of the experiment: a page of its own that needs no backend. The cases, with the
// exercises generated for them, are the files of experiment/cases/. The build is a single
// index.html with everything in it, those files included, so that the site works wherever that
// file is put, even in a sandboxed frame; the preview reads them as files instead.
export default defineConfig(({ command }) => ({
  plugins: [react(), singleFile({ __CASE_FILES__: caseFiles })],
  base: './',
  publicDir: command === 'serve' ? CASES : false,
  build: {
    outDir: 'dist-experiment',
    emptyOutDir: true,
    rollupOptions: { input: 'experiment.html' },
  },
}))
