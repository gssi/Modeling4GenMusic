// Records what the static demo of the studio serves in place of the backend: the models of the
// experiment cases as the backend returns them, their validation, the rules, and the derivations and
// generations already made for the cases. Nothing is derived or generated here: the derived specs,
// the traces and the exercises are the ones kept in cases/.
//
//   cd backend && SERVER_PORT=8091 STUDIO_WORKSPACE_DIR=../experiment/.workspace-demo mvn spring-boot:run
//   node experiment/demo-snapshot.mjs [--api http://localhost:8091/api]
//
// The backend must run on a workspace of its own: the models of the cases are replaced in it. The
// result is demo/snapshot.json, read by the page built with `npm run build:demo` in frontend/.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { homedir, hostname, userInfo } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const CASES = join(HERE, 'cases')
const OUT = join(HERE, 'demo', 'snapshot.json')

const args = process.argv.slice(2)
const at = args.indexOf('--api')
const api = (at < 0 ? 'http://localhost:8091/api' : args[at + 1]).replace(/\/+$/, '')

async function call(path, init) {
  const response = await fetch(api + path, init)
  if (!response.ok) throw new Error(`${init?.method ?? 'GET'} ${path}: ${response.status} ${await response.text()}`)
  return response
}
const get = async (path) => (await call(path)).json()

// ---------------------------------------------------------------- the models of the cases

const folders = readdirSync(CASES, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && existsSync(join(CASES, entry.name, 'result.json')))
  .map((entry) => entry.name)
  .sort()
const cases = folders.map((folder) => ({ folder, info: JSON.parse(readFileSync(join(CASES, folder, 'case.json'), 'utf8')) }))

// what cites comes after what is cited; deleted in the opposite order, so that the script can run again
const files = [
  [join(CASES, 'shared', 'default.needs.xmi'), undefined, 'Shared'],
  [join(CASES, 'shared', 'piano.quality.xmi'), undefined, 'Shared'],
  ...cases.flatMap(({ folder, info }) => [
    [join(CASES, folder, `${folder}.profile.xmi`), undefined, `Experiment/${info.id}`],
    [join(CASES, folder, `${folder}.intent.xmi`), 'intent', `Experiment/${info.id}`],
    [join(CASES, folder, `${folder}.intent.derived.xmi`), 'derived', `Experiment/${info.id}`],
    [join(CASES, folder, `${folder}.intent.weaving.xmi`), undefined, `Experiment/${info.id}`],
  ]),
]
const idOf = (file) => basename(file, '.xmi')

const existing = new Set((await get('/models')).map((m) => m.id))
for (const [file] of [...files].reverse()) if (existing.has(idOf(file))) await call(`/models/${idOf(file)}`, { method: 'DELETE' })
const strangers = (await get('/models')).map((m) => m.id)
if (strangers.length) throw new Error(`The workspace holds other models (${strangers.join(', ')}): use one made for the demo.`)

for (const [file, role, folder] of files) {
  const form = new FormData()
  form.append('file', new Blob([readFileSync(file)], { type: 'text/xml' }), basename(file))
  if (role) form.append('role', role)
  form.append('folder', folder)
  await call('/models/import', { method: 'POST', body: form })
}

// ---------------------------------------------------------------- what the backend answers

const summaries = await get('/metamodels')
const descriptors = {}
for (const summary of summaries) descriptors[summary.prefix] = await get(`/metamodels/${summary.prefix}`)

const models = {}
for (const header of await get('/models')) {
  const versions = await get(`/models/${header.id}/versions`)
  models[header.id] = {
    document: await get(`/models/${header.id}`),
    layout: await get(`/models/${header.id}/layout`),
    // one version, the import: its day is the day of the snapshot, the hour says nothing
    versions: versions.map((v) => ({ ...v, savedAt: `${v.savedAt.slice(0, 10)}T00:00:00Z` })),
    xmi: await (await call(`/models/${header.id}/xmi`)).text(),
    diagnostics: await (await call(`/models/${header.id}/validate`, { method: 'POST' })).json(),
  }
}

const derivations = []
const generations = {}
for (const { folder } of cases) {
  const recorded = JSON.parse(readFileSync(join(CASES, folder, 'result.json'), 'utf8'))
  derivations.push({
    learnerModelId: `${folder}.profile`,
    teacherIntentModelId: `${folder}.intent`,
    derivedSpecModelId: `${folder}.intent.derived`,
    weavingModelId: `${folder}.intent.weaving`,
    diagnostics: recorded.derivationDiagnostics ?? [],
  })
  generations[`${folder}.intent.derived`] = {
    abc: recorded.attempts[recorded.chosenAttempt - 1].abc,
    metadata: recorded.metadata,
    report: recorded.report,
    attempts: recorded.attempts,
  }
}

const snapshot = {
  metamodels: summaries,
  descriptors,
  models,
  folders: await get('/folders'),
  rules: await get('/rules'),
  transformation: await get('/derivations/script'),
  metrics: await get('/generations/metrics'),
  derivations,
  generations,
}

// ---------------------------------------------------------------- nothing of this machine in it

const text = `${JSON.stringify(snapshot, null, 1)}\n`
const local = [homedir(), userInfo().username, hostname(), 'localhost', '127.0.0.1', 'file:/'].filter((word) => word.length > 2)
const found = local.filter((word) => text.includes(word))
if (found.length) throw new Error(`The snapshot names this machine (${found.join(', ')}): not written.`)

mkdirSync(dirname(OUT), { recursive: true })
writeFileSync(OUT, text)
console.log(`Written ${OUT}: ${Object.keys(models).length} models, ${derivations.length} derivations, ${Object.keys(generations).length} generations`)
