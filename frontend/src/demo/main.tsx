import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/atkinson-hyperlegible/400.css'
import '@fontsource/atkinson-hyperlegible/700.css'
import '@xyflow/react/dist/style.css'
import '../index.css'
import './demo.css'
import App from '../App'
import { useStudio } from '../app/store'
import { downloadText } from '../editor/download'
import { DemoServer, type Snapshot } from './server'

// The static demo: the studio as it is, with the calls to the backend answered in the page from a
// snapshot (see server.ts). The built page carries the snapshot in itself, and then nothing is
// asked to the site it comes from; the preview reads it as a file.

declare global {
  interface Window {
    __SNAPSHOT__?: Snapshot
  }
}

const network = window.fetch.bind(window)
const root = createRoot(document.getElementById('root')!)

function address(input: RequestInfo | URL): URL {
  return new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url, window.location.href)
}

function install(server: DemoServer) {
  window.fetch = async (input, init) => {
    const url = address(input)
    if (!url.pathname.startsWith('/api/')) return network(input, init)
    const { status, body } = server.handle({
      method: (init?.method ?? 'GET').toUpperCase(),
      path: url.pathname.slice('/api'.length),
      query: Object.fromEntries(url.searchParams),
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
    })
    return new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
  }

  // The XMI export is a link to the backend: here the recorded file is handed over instead.
  document.addEventListener(
    'click',
    (event) => {
      const link = (event.target as Element | null)?.closest?.('a[href*="/api/models/"]')
      const id = link && /^\/api\/models\/([^/]+)\/xmi$/.exec(address(link.getAttribute('href')!).pathname)?.[1]
      if (!id) return
      event.preventDefault()
      const xmi = server.xmi(decodeURIComponent(id))
      if (xmi) downloadText(xmi, `${decodeURIComponent(id)}.xmi`, 'application/xml')
      else {
        useStudio.getState().notify({
          kind: 'error',
          text: 'The static demo exports as XMI only the models that are still as they were recorded. Use the YAML or the JSON export for this one.',
        })
      }
    },
    true,
  )
}

async function snapshot(): Promise<Snapshot> {
  if (window.__SNAPSHOT__) return window.__SNAPSHOT__
  const response = await network('./snapshot.json')
  if (!response.ok) throw new Error(`snapshot.json: ${response.status}`)
  return (await response.json()) as Snapshot
}

snapshot().then(
  (recorded) => {
    install(new DemoServer(recorded))
    root.render(
      <StrictMode>
        <App />
        <p className="demo-badge" title="The models, their validation, the derivations and the exercises were recorded on the studio. Changes stay in this page and are lost when it is reloaded.">
          Static demo · recorded data
        </p>
      </StrictMode>,
    )
  },
  (e: unknown) => {
    root.render(<p className="demo-failed">The demo could not read its data ({e instanceof Error ? e.message : String(e)}).</p>)
  },
)
