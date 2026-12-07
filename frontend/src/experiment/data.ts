/** What the site reads: the files the experiment runner leaves in experiment/cases/. */

export interface CaseEntry {
  id: string
  folder: string
  title: string
  generated: boolean
}

export interface CaseInfo {
  id: string
  title: string
  learner: string
  needs: { type: string; description: string }[]
  intent: string
  expectation: string
}

export interface Origin {
  source: string
  label: string
  needType?: string
  rules?: string[]
  kind?: string
  rationale?: string
  originalValue?: string
  newValue?: string
}

export interface Requirement {
  id: string
  kind: string
  text: string
  enforced: boolean
  strength: string
  appliedBy?: string
  origin: Origin
}

export interface Requirements {
  case: string
  staffScale: number
  requirements: Requirement[]
}

export interface Check {
  name: string
  passed: boolean
  blocking: boolean
  message: string
}

export interface Report {
  valid: boolean
  checks: Check[]
}

export interface Result {
  case: string
  intentWarnings: { rule: string; severity: string; message: string }[]
  metadata: Record<string, string | number | undefined>
  valid: boolean
  report: Report
  chosenAttempt: number
  attempts: { abc: string; report: Report }[]
}

export interface CaseData {
  entry: CaseEntry
  info: CaseInfo
  requirements: Requirements
  abc: string
}

declare global {
  interface Window {
    /** In the built page: the files of experiment/cases/, as text, under their path. */
    __CASE_FILES__?: Record<string, string>
  }
}

/** A file of the cases: the one the page carries in itself, or else the one beside it on the site. */
async function read(path: string): Promise<string> {
  const carried = window.__CASE_FILES__?.[path]
  if (carried !== undefined) return carried
  const response = await fetch(path)
  if (!response.ok) throw new Error(`${path}: ${response.status}`)
  return response.text()
}

const readJson = async <T>(path: string): Promise<T> => JSON.parse(await read(path)) as T

export const loadCases = (): Promise<CaseEntry[]> => readJson('cases.json')

export async function loadCase(entry: CaseEntry): Promise<CaseData> {
  const [info, requirements, abc] = await Promise.all([
    readJson<CaseInfo>(`${entry.folder}/case.json`),
    readJson<Requirements>(`${entry.folder}/requirements.json`),
    read(`${entry.folder}/exercise.abc`),
  ])
  return { entry, info, requirements, abc }
}

/** The checks, the discarded attempts and the request sent to the music model: researchers only. */
export const loadResult = (entry: CaseEntry): Promise<Result> => readJson(`${entry.folder}/result.json`)

const fileName = (path: string) => path.slice(path.lastIndexOf('/') + 1)

/** Where a file of the cases is downloaded from: the page itself, when it carries the file. */
function address(path: string): string {
  const carried = window.__CASE_FILES__?.[path]
  return carried === undefined ? path : `data:application/octet-stream;charset=utf-8,${encodeURIComponent(carried)}`
}

/** The models of a case that can be downloaded, in the order of the pipeline. */
export function downloads(entry: CaseEntry): { label: string; href: string; fileName: string }[] {
  const f = entry.folder
  return [
    { label: 'Exercise (ABC notation)', path: `${f}/exercise.abc` },
    { label: 'Learner profile (XMI)', path: `${f}/${f}.profile.xmi` },
    { label: 'Teaching intent (XMI)', path: `${f}/${f}.intent.xmi` },
    { label: 'Derived exercise spec (XMI)', path: `${f}/${f}.intent.derived.xmi` },
    { label: 'Derivation trace (XMI)', path: `${f}/${f}.intent.weaving.xmi` },
    { label: 'Catalog of need types (XMI)', path: 'shared/default.needs.xmi' },
    { label: 'Requirements (JSON)', path: `${f}/requirements.json` },
  ].map(({ label, path }) => ({ label, href: address(path), fileName: fileName(path) }))
}
