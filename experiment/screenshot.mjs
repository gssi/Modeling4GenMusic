// Takes the picture of the studio on case C2: on the left the derived spec with the provenance of the
// tempo limit, on the right the published exercise with the outcome of its checks. The two views
// cannot be on screen together, so they are captured one after the other and put side by side.
//
// It needs a running studio on a workspace of its own, so that the models of workspace/ are not touched:
//
//   cd backend  && STUDIO_WORKSPACE_DIR=../experiment/.workspace-screenshot mvn spring-boot:run
//   cd frontend && npm run dev
//   cd frontend && node ../experiment/screenshot.mjs tool.png
//
// STUDIO_URL says where the studio answers (default http://localhost:5173). The exercise is the one
// recorded in cases/c2/result.json, given to the page in place of a new generation: no music model runs.
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const { chromium } = createRequire(resolve(process.cwd(), 'package.json'))('@playwright/test')

const HERE = dirname(fileURLToPath(import.meta.url))
const CASES = join(HERE, 'cases')
const CASE = 'c2'
const STUDIO = (process.env.STUDIO_URL ?? 'http://localhost:5173').replace(/\/+$/, '')
const OUT = resolve(process.argv[2] ?? 'tool.png')
const WORKSPACE = 'default'
const SCALE = 2
const WIDTH = 1600
const HEIGHT = 900
const GAP = 16

// ---------------------------------------------------------------- models of the case

async function call(path, init) {
  const response = await fetch(`${STUDIO}/api${path}${path.includes('?') ? '&' : '?'}workspaceId=${WORKSPACE}`, init)
  if (!response.ok) throw new Error(`${init?.method ?? 'GET'} ${path}: ${response.status} ${await response.text()}`)
  return response
}

async function importXmi(file, role, folder) {
  const form = new FormData()
  form.append('file', new Blob([readFileSync(file)]), basename(file))
  const query = new URLSearchParams({ folder })
  if (role) query.set('role', role)
  await call(`/models/import?${query}`, { method: 'POST', body: form })
}

// what cites comes after what is cited; deleted in the opposite order, so that the script can run again
const models = [
  [join(CASES, 'shared', 'default.needs.xmi'), undefined, 'Shared'],
  [join(CASES, 'shared', 'piano.quality.xmi'), undefined, 'Shared'],
  [join(CASES, CASE, `${CASE}.profile.xmi`), undefined, 'C2'],
  [join(CASES, CASE, `${CASE}.intent.xmi`), 'intent', 'C2'],
  [join(CASES, CASE, `${CASE}.intent.derived.xmi`), 'derived', 'C2'],
  [join(CASES, CASE, `${CASE}.intent.weaving.xmi`), undefined, 'C2'],
]
const existing = new Set((await (await call('/models')).json()).map((m) => m.id))
for (const [file] of [...models].reverse()) {
  const id = basename(file, '.xmi')
  if (existing.has(id)) await call(`/models/${id}`, { method: 'DELETE' })
}
for (const [file, role, folder] of models) await importXmi(file, role, folder)

// ---------------------------------------------------------------- the two views

const recorded = JSON.parse(readFileSync(join(CASES, CASE, 'result.json'), 'utf8'))
const generation = {
  abc: recorded.attempts[recorded.chosenAttempt - 1].abc,
  metadata: recorded.metadata,
  report: recorded.report,
  attempts: recorded.attempts,
}

const browser = await chromium.launch()

async function open(viewport) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: SCALE })
  await page.route('**/api/generations?*', (route) =>
    route.request().method() === 'POST' ? route.fulfill({ json: generation }) : route.continue(),
  )
  await page.goto(STUDIO)
  await page.getByRole('navigation', { name: 'Workspace models' }).locator('button.tree-main', { hasText: `${CASE}.intent.derived` }).click()
  await page.locator('.react-flow__node[data-id="spec"]').waitFor()
  return page
}

/** The derived spec as a diagram, coloured by provenance, with the reasons of the tempo limit in view. */
async function derivedSpec() {
  const page = await open({ width: WIDTH, height: HEIGHT })
  await page.getByRole('button', { name: 'Fit', exact: true }).click()
  await page.locator('.react-flow__node[data-id="spec"]').click()
  await page.getByRole('button', { name: 'Derivation log' }).click()
  // the limit on the tempo: in the properties of the spec and in the log of the derivation
  await page.locator('.shell-right').getByText('Conflict fixed', { exact: false }).first().evaluate((e) => e.scrollIntoView({ block: 'center' }))
  await page.locator('.derivation-log li', { hasText: 'TempoLimit' }).first().evaluate((e) => e.scrollIntoView({ block: 'center' }))
  await page.waitForTimeout(400)
  return page.screenshot()
}

/** The published exercise in the exercise view: the score and the checks against the spec. */
async function exercise() {
  const page = await open({ width: 1400, height: 2400 })
  await page.getByRole('group', { name: 'Model view' }).getByRole('button', { name: 'Exercise', exact: true }).click()
  await page.getByRole('button', { name: 'Generate exercise' }).click()
  const score = page.locator('.form-view > section', { has: page.getByRole('heading', { name: 'Score' }) })
  const checks = page.locator('.form-view > section', { has: page.getByRole('heading', { name: 'Check against the spec' }) })
  await score.locator('svg').first().waitFor()
  await page.waitForTimeout(400)
  const a = await score.boundingBox()
  const b = await checks.boundingBox()
  const pad = 12
  const x = Math.min(a.x, b.x) - pad
  const y = a.y - pad
  return page.screenshot({
    clip: { x, y, width: Math.max(a.x + a.width, b.x + b.width) + pad - x, height: b.y + b.height + pad - y },
  })
}

const left = await derivedSpec()
const right = await exercise()

// ---------------------------------------------------------------- side by side

const frame = await browser.newPage({ viewport: { width: 4000, height: HEIGHT }, deviceScaleFactor: SCALE })
const image = (png) => `<img src="data:image/png;base64,${png.toString('base64')}">`
await frame.setContent(`
  <style>
    body { margin: 0; background: #fff; }
    figure { display: inline-flex; gap: ${GAP}px; margin: 0; height: ${HEIGHT}px; }
    img { height: ${HEIGHT}px; display: block; box-sizing: border-box; border: 1px solid #c9ced8; }
  </style>
  <figure>${image(left)}${image(right)}</figure>`)
await frame.locator('img').last().evaluate((img) => img.decode())
writeFileSync(OUT, await frame.locator('figure').screenshot())
await browser.close()
console.log(`Written ${OUT}`)
