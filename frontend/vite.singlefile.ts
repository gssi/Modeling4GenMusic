import type { Plugin } from 'vite'

/**
 * Builds a page as one self-contained HTML file: the script, as a classic one, and the styles are
 * written in the page, with fonts and images as data URIs. Such a page also works where the browser
 * refuses every request to its own site, as in a sandboxed frame with an opaque origin.
 *
 * `globals` are values written in the page before the script, each one as a property of `window`:
 * the data the page would otherwise have to fetch.
 */
export function singleFile(globals: Record<string, () => unknown> = {}): Plugin {
  return {
    name: 'single-file',
    apply: 'build',
    enforce: 'post',

    config: () => ({
      build: {
        assetsInlineLimit: () => true,
        cssCodeSplit: false,
        modulePreload: false,
        rollupOptions: { output: { format: 'iife' } },
      },
    }),

    generateBundle(_, bundle) {
      const files = Object.values(bundle)
      const scripts = files.filter((file) => file.type === 'chunk')
      const assets = files.filter((file) => file.type === 'asset')
      const pages = assets.filter((file) => file.fileName.endsWith('.html'))
      const styles = assets.filter((file) => file.fileName.endsWith('.css'))
      const others = assets.filter((file) => !pages.includes(file) && !styles.includes(file))
      if (pages.length !== 1 || scripts.length !== 1) {
        throw new Error(`A single-file build needs one page and one script: found ${pages.length} and ${scripts.length}`)
      }
      if (others.length) throw new Error(`Files that cannot be written in the page: ${others.map((file) => file.fileName).join(', ')}`)

      const [page] = pages
      const [script] = scripts
      const css = styles.map((file) => String(file.source)).join('\n')
      if (/<\/style/i.test(css)) throw new Error('The styles hold a closing style tag and cannot be written in the page')

      const data = Object.entries(globals)
        .map(([name, value]) => `<script>window[${inScript(JSON.stringify(name))}] = ${inScript(JSON.stringify(value()))}</script>\n`)
        .join('')

      // functions as replacements: the texts put in the page are not patterns
      const html = String(page.source)
        .replace(/\s*<script\b[^>]*\bsrc="[^"]*"[^>]*><\/script>/g, '')
        .replace(/\s*<link\b[^>]*\brel="stylesheet"[^>]*>/g, '')
        .replace('</head>', () => `<style>${css}</style>\n</head>`)
        .replace('</body>', () => `${data}<script>${inScript(script.code)}</script>\n</body>`)
      if (/<(script|link)\b[^>]*\b(src|href)=/.test(html)) throw new Error('The page still refers to other files')

      page.source = html
      for (const file of [...scripts, ...styles]) delete bundle[file.fileName]
    },
  }
}

/** The line separators that JSON allows as they are and that older scripts do not. */
const LINE_BREAKS = new RegExp(`[${String.fromCharCode(0x2028, 0x2029)}]`, 'g')

/**
 * A script as it can be written inside a script element: nothing in it may read as the end of the
 * element or as the start of a comment of the page. The escapes are valid in strings, in template
 * literals and in regular expressions, the only places where those sequences appear.
 */
function inScript(code: string): string {
  return code.replace(/<(?=\/script|!--)/gi, '\\x3C').replace(LINE_BREAKS, (char) => `\\u${char.charCodeAt(0).toString(16)}`)
}
