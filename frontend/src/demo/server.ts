import type {
  AssistantStatus,
  DerivationResult,
  Diagnostic,
  GenerationResult,
  GeneratorInfo,
  MetamodelDescriptor,
  MetamodelSummary,
  MetricInfo,
  ModelDocument,
  ModelHeader,
  ModelLayout,
  ModelObject,
  ModelVersion,
  RuleSet,
  TransformationScript,
} from '../api/types'

/**
 * The backend of the static demo: it answers the calls of the studio from a snapshot recorded on the
 * real one (experiment/demo-snapshot.mjs). What the user changes is kept in memory and is lost with
 * the page. Validation, derivation and generation are never computed here: they are the recorded
 * ones, given only for models that are still as they were recorded.
 */

export interface RecordedModel {
  document: ModelDocument
  layout: ModelLayout
  versions: ModelVersion[]
  xmi: string
  diagnostics: Diagnostic[]
}

/** A derivation already made: the two models it read and what it wrote. */
export interface RecordedDerivation extends DerivationResult {
  learnerModelId: string
  teacherIntentModelId: string
}

export interface Snapshot {
  metamodels: MetamodelSummary[]
  descriptors: Record<string, MetamodelDescriptor>
  models: Record<string, RecordedModel>
  folders: string[]
  rules: RuleSet[]
  transformation: TransformationScript
  metrics: MetricInfo[]
  derivations: RecordedDerivation[]
  generations: Record<string, GenerationResult>
}

export interface DemoRequest {
  method: string
  /** The path after `/api`, as `/models/c2.intent`. */
  path: string
  query?: Record<string, string>
  body?: unknown
}

export interface DemoResponse {
  status: number
  body?: unknown
}

interface Entry {
  document: ModelDocument
  layout: ModelLayout
  versions: ModelVersion[]
  /** The content of each version. */
  history: Record<number, ModelObject[]>
  /** The content is still the recorded one. */
  recorded: boolean
}

class Refusal extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

const badRequest = (message: string) => new Refusal(400, message)
const notFound = (message: string) => new Refusal(404, message)
const conflict = (message: string) => new Refusal(409, message)
const notInDemo = (what: string) => new Refusal(501, `${what} is not available in the static demo: it needs the server of the studio.`)

const MAX_FOLDER_NAME = 60
const MAX_FOLDER_DEPTH = 4

const copy = <T>(value: T): T => structuredClone(value)
const isControl = (char: string) => char < ' ' || (char >= '\u007f' && char <= '\u009f')
const isInside = (folder: string, ancestor: string) => folder === ancestor || folder.startsWith(`${ancestor}/`)

function withParents(folder: string | undefined): string[] {
  if (!folder) return []
  const levels = folder.split('/')
  return levels.map((_, i) => levels.slice(0, i + 1).join('/'))
}

/** A folder as it is kept: levels separated by a single `/`, each one trimmed; undefined for no folder. */
function folderPath(folder: unknown): string | undefined {
  if (typeof folder !== 'string') return undefined
  const levels = folder.split('/').map((level) => level.trim()).filter(Boolean)
  const invalid = levels.find((name) => name.length > MAX_FOLDER_NAME || [...name].some(isControl))
  if (invalid) throw badRequest(`Invalid folder name: ${invalid}`)
  if (levels.length > MAX_FOLDER_DEPTH) throw badRequest(`Folders can be nested ${MAX_FOLDER_DEPTH} levels at most`)
  return levels.length ? levels.join('/') : undefined
}

function requireFolderPath(path: unknown): string {
  const folder = folderPath(path)
  if (!folder) throw badRequest('Folder name is required')
  return folder
}

function slug(name: string): string {
  const ascii = name.normalize('NFD').replace(/\p{M}/gu, '')
  return ascii.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'model'
}

const blankToUndefined = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : undefined)

function header({ id, name, metamodel, role, folder, version }: ModelDocument): ModelHeader {
  return { id, name, metamodel, ...(role ? { role } : {}), ...(folder ? { folder } : {}), version }
}

/** The other models the objects refer to. */
function cited(roots: ModelObject[], into = new Set<string>()): Set<string> {
  for (const object of roots) {
    for (const refs of Object.values(object.references)) for (const ref of refs) if (ref.model) into.add(ref.model)
    for (const children of Object.values(object.contents)) cited(children, into)
  }
  return into
}

export class DemoServer {
  private readonly snapshot: Snapshot
  private readonly now: () => string
  private readonly models = new Map<string, Entry>()
  private readonly declared: Set<string>

  constructor(snapshot: Snapshot, now: () => string = () => new Date().toISOString()) {
    this.snapshot = snapshot
    this.now = now
    for (const id of Object.keys(snapshot.models)) this.models.set(id, this.recordedEntry(id))
    this.declared = new Set(snapshot.folders.flatMap(withParents))
  }

  /** Never throws: what is refused comes back as the backend would send it, with a message. */
  handle(request: DemoRequest): DemoResponse {
    try {
      return this.route(request)
    } catch (e) {
      if (e instanceof Refusal) return { status: e.status, body: { status: e.status, message: e.message } }
      throw e
    }
  }

  /** The XMI of a model, for the ones that are still as they were recorded. */
  xmi(id: string): string | undefined {
    return this.models.get(id)?.recorded ? this.snapshot.models[id]?.xmi : undefined
  }

  // ---------------------------------------------------------------- routes

  private route({ method, path, query = {}, body }: DemoRequest): DemoResponse {
    const segments = path.split('/').filter(Boolean).map(decodeURIComponent)
    const [area, a, b, c, d] = segments
    const data = (body ?? {}) as Record<string, unknown>
    const ok = (value: unknown, status = 200): DemoResponse => ({ status, body: value })
    const done: DemoResponse = { status: 204 }
    const is = (verb: string, length: number) => method === verb && segments.length === length

    switch (area) {
      case 'metamodels': {
        if (is('GET', 1)) return ok(this.snapshot.metamodels)
        const descriptor = this.snapshot.descriptors[a]
        if (is('GET', 2) && descriptor) return ok(descriptor)
        break
      }
      case 'models': {
        if (is('GET', 1)) return ok(this.list(query.metamodel))
        if (is('POST', 1)) return ok(this.create(data), 201)
        if (a === 'import') throw notInDemo('The import of an XMI file')
        if (is('GET', 2)) return ok(copy(this.entry(a).document))
        if (is('PUT', 2)) return ok(this.replace(a, data as unknown as ModelDocument))
        if (is('DELETE', 2)) {
          this.entry(a)
          this.models.delete(a)
          return done
        }
        if (is('PUT', 3) && b === 'folder') return ok(this.move(a, data.folder))
        if (is('PUT', 3) && b === 'name') return ok(this.rename(a, data.name))
        if (is('GET', 3) && b === 'layout') return ok(copy(this.entry(a).layout))
        if (is('PUT', 3) && b === 'layout') {
          this.entry(a).layout = copy(data as ModelLayout)
          return ok(data)
        }
        if (is('GET', 3) && b === 'versions') return ok([...this.entry(a).versions].sort((x, y) => y.version - x.version))
        if (is('GET', 4) && b === 'versions') return ok(this.version(a, Number(c)))
        if (is('POST', 5) && b === 'versions' && d === 'restore') return ok(this.restore(a, Number(c)))
        if (is('POST', 3) && b === 'validate') return ok(this.validate(a))
        if (is('POST', 3) && b === 'fixes') throw notInDemo('A quick fix')
        break
      }
      case 'folders': {
        if (is('GET', 1)) return ok(this.folders())
        if (is('POST', 1)) return ok({ path: this.createFolder(data.path) }, 201)
        if (is('PUT', 1)) return ok({ path: this.moveFolder(data.from, data.to) })
        if (is('DELETE', 1)) {
          this.deleteFolder(query.path, query.recursive === 'true')
          return done
        }
        break
      }
      case 'derivations': {
        if (is('POST', 1)) return ok(this.derive(String(data.learnerModelId), String(data.teacherIntentModelId)))
        if (is('GET', 2) && a === 'script') return ok(this.snapshot.transformation)
        if (a === 'script') throw notInDemo('Changing the derivation rules')
        break
      }
      case 'generations': {
        if (is('GET', 2) && a === 'generators') return ok(this.generators())
        if (is('GET', 2) && a === 'metrics') return ok(this.snapshot.metrics)
        if (is('POST', 1)) return ok(this.generate(String(data.specModelId)))
        break
      }
      case 'rules': {
        if (is('GET', 1)) return ok(this.snapshot.rules)
        if (segments.length > 1) throw notInDemo('Changing the validation rules')
        break
      }
      case 'assistant': {
        const status: AssistantStatus = { available: false, model: '', reason: 'The rule assistant is not part of the static demo', server: null }
        if (is('GET', 1)) return ok(status)
        throw notInDemo('The rule assistant')
      }
    }
    throw notFound(`Unknown request: ${method} ${path}`)
  }

  // ---------------------------------------------------------------- models

  private recordedEntry(id: string): Entry {
    const { document, layout, versions } = copy(this.snapshot.models[id])
    return { document, layout, versions, history: { [document.version]: document.roots }, recorded: true }
  }

  private entry(id: string): Entry {
    const entry = this.models.get(id)
    if (!entry) throw notFound(`Unknown model: ${id}`)
    return entry
  }

  private list(metamodel?: string): ModelHeader[] {
    return [...this.models.values()]
      .map((entry) => header(entry.document))
      .filter((model) => !metamodel || model.metamodel === metamodel)
      .sort((x, y) => x.name.localeCompare(y.name, 'en', { sensitivity: 'base' }))
  }

  /** A new state of a model, added to its history. */
  private write(entry: Entry, next: ModelDocument, origin: NonNullable<ModelVersion['origin']>, restoredFrom?: number): ModelDocument {
    entry.document = next
    entry.history[next.version] = next.roots
    entry.versions.push({
      version: next.version,
      name: next.name,
      ...(next.role ? { role: next.role } : {}),
      savedAt: this.now(),
      origin,
      ...(restoredFrom === undefined ? {} : { restoredFrom }),
    })
    return copy(next)
  }

  private create(request: Record<string, unknown>): ModelDocument {
    const metamodel = String(request.metamodel ?? '')
    if (!this.snapshot.metamodels.some((m) => m.nsURI === metamodel)) throw badRequest(`Unknown metamodel: ${metamodel}`)
    const name = blankToUndefined(request.name)
    if (!name) throw badRequest('Model name is required')
    const base = slug(name)
    let id = base
    for (let i = 2; this.models.has(id); i++) id = `${base}-${i}`
    const roots = Array.isArray(request.roots) ? copy(request.roots as ModelObject[]) : []
    const role = blankToUndefined(request.role)
    const folder = folderPath(request.folder)
    const document: ModelDocument = { id, name, metamodel, ...(role ? { role } : {}), ...(folder ? { folder } : {}), version: 1, roots }
    const entry: Entry = { document, layout: {}, versions: [], history: {}, recorded: false }
    this.models.set(id, entry)
    this.register(folder)
    return this.write(entry, document, roots.length ? 'IMPORTED' : 'CREATED')
  }

  private replace(id: string, sent: ModelDocument): ModelDocument {
    const entry = this.entry(id)
    const current = entry.document
    if (sent.version !== current.version) {
      throw conflict(`Model '${id}' was modified elsewhere (current version ${current.version}, received ${sent.version})`)
    }
    if (!Array.isArray(sent.roots)) throw badRequest('Malformed request body')
    const role = sent.role === undefined || sent.role === null ? current.role : blankToUndefined(sent.role)
    const next: ModelDocument = {
      ...header(current),
      name: blankToUndefined(sent.name) ?? current.name,
      role,
      version: current.version + 1,
      roots: copy(sent.roots),
    }
    if (!role) delete next.role
    entry.recorded = false
    return this.write(entry, next, 'SAVED')
  }

  private move(id: string, folder: unknown): ModelHeader {
    const entry = this.entry(id)
    const target = folderPath(folder)
    entry.document = { ...entry.document, folder: target }
    if (!target) delete entry.document.folder
    this.register(target)
    return header(entry.document)
  }

  private rename(id: string, name: unknown): ModelHeader {
    const entry = this.entry(id)
    const next = blankToUndefined(name)
    if (!next) throw badRequest('Model name is required')
    entry.document = { ...entry.document, name: next }
    return header(entry.document)
  }

  private version(id: string, version: number): ModelDocument {
    const entry = this.entry(id)
    const info = entry.versions.find((v) => v.version === version)
    const roots = entry.history[version]
    if (!info || !roots) throw notFound(`Model '${id}' has no version ${version} in its history`)
    const { metamodel, folder } = entry.document
    return copy({ id, name: info.name, metamodel, ...(info.role ? { role: info.role } : {}), ...(folder ? { folder } : {}), version, roots })
  }

  private restore(id: string, version: number): ModelDocument {
    const entry = this.entry(id)
    if (version === entry.document.version) throw badRequest(`Version ${version} of '${id}' is already the current one`)
    const roots = this.version(id, version).roots
    entry.recorded = false
    return this.write(entry, { ...entry.document, version: entry.document.version + 1, roots }, 'RESTORED', version)
  }

  // ---------------------------------------------------------------- folders

  private folders(): string[] {
    const all = new Set(this.declared)
    for (const entry of this.models.values()) for (const folder of withParents(entry.document.folder)) all.add(folder)
    return [...all].sort()
  }

  private register(folder: string | undefined) {
    for (const each of withParents(folder)) this.declared.add(each)
  }

  private createFolder(path: unknown): string {
    const folder = requireFolderPath(path)
    if (this.folders().includes(folder)) throw conflict(`Folder '${folder}' already exists`)
    this.register(folder)
    return folder
  }

  private moveFolder(from: unknown, to: unknown): string {
    const source = requireFolderPath(from)
    const target = requireFolderPath(to)
    const existing = this.folders()
    if (!existing.includes(source)) throw notFound(`Unknown folder: ${source}`)
    if (source === target) return target
    if (isInside(target, source)) throw badRequest('A folder cannot be moved inside itself')
    if (existing.includes(target)) throw conflict(`Folder '${target}' already exists`)
    const moved = existing.filter((f) => isInside(f, source)).map((f) => target + f.slice(source.length))
    // checked before anything changes: a folder too deep after the move leaves all as it was
    moved.forEach(folderPath)

    for (const entry of this.models.values()) {
      const folder = entry.document.folder
      if (folder && isInside(folder, source)) entry.document = { ...entry.document, folder: target + folder.slice(source.length) }
    }
    for (const folder of [...this.declared]) if (isInside(folder, source)) this.declared.delete(folder)
    this.register(target)
    moved.forEach((folder) => this.declared.add(folder))
    return target
  }

  private deleteFolder(path: unknown, recursive: boolean) {
    const folder = requireFolderPath(path)
    if (!this.folders().includes(folder)) throw notFound(`Unknown folder: ${folder}`)
    const inside = [...this.models.values()].filter((e) => e.document.folder && isInside(e.document.folder, folder))
    if (inside.length && !recursive) {
      throw conflict(`Folder '${folder}' is not empty: it holds ${inside.length} ${inside.length === 1 ? 'model' : 'models'}`)
    }
    for (const entry of inside) this.models.delete(entry.document.id)
    for (const each of [...this.declared]) if (isInside(each, folder)) this.declared.delete(each)
  }

  // ---------------------------------------------------------------- what is only recorded

  /** The model and every model it refers to, directly or not, are still as they were recorded. */
  private unchanged(id: string, seen = new Set<string>()): boolean {
    if (seen.has(id)) return true
    seen.add(id)
    const entry = this.models.get(id)
    if (!entry?.recorded) return false
    return [...cited(entry.document.roots)].every((other) => this.unchanged(other, seen))
  }

  private validate(id: string): Diagnostic[] {
    this.entry(id)
    if (this.unchanged(id)) return copy(this.snapshot.models[id].diagnostics)
    return [
      {
        id: `${id}#StaticDemo`,
        modelId: id,
        elementId: null,
        severity: 'INFO',
        constraint: 'StaticDemo',
        message:
          'Not validated: this model, or a model it refers to, was changed in this session, and the static demo shows only the validation recorded for the original models.',
        fixes: [],
      },
    ]
  }

  private derive(learnerModelId: string, teacherIntentModelId: string): DerivationResult {
    this.entry(learnerModelId)
    this.entry(teacherIntentModelId)
    const recorded = this.snapshot.derivations.find(
      (d) => d.learnerModelId === learnerModelId && d.teacherIntentModelId === teacherIntentModelId,
    )
    if (!recorded) {
      throw new Refusal(422, 'the static demo holds only the derivations recorded for the experiment cases, and this pair of models is not one of them.')
    }
    if (!this.unchanged(learnerModelId) || !this.unchanged(teacherIntentModelId)) {
      throw new Refusal(422, 'these models were changed in this session, and the static demo cannot derive again: it holds only the recorded derivation.')
    }
    // as a derivation does: the two derived models are written again, where the user has put them
    for (const id of [recorded.derivedSpecModelId, recorded.weavingModelId]) {
      const previous = this.models.get(id)
      const fresh = this.recordedEntry(id)
      if (!previous) {
        this.models.set(id, fresh)
        this.register(fresh.document.folder)
        continue
      }
      const next = { ...fresh.document, folder: previous.document.folder, version: previous.document.version + 1 }
      if (!next.folder) delete next.folder
      previous.recorded = true
      this.write(previous, next, 'DERIVED')
    }
    const { derivedSpecModelId, weavingModelId, diagnostics } = recorded
    return copy({ derivedSpecModelId, weavingModelId, diagnostics })
  }

  private generators(): GeneratorInfo[] {
    // no model is named here: the exercise says which one wrote it
    return [
      {
        id: 'recorded',
        label: 'Recorded generation',
        model: null,
        available: true,
        reason: null,
        isDefault: true,
        server: null,
      },
    ]
  }

  private generate(specModelId: string): GenerationResult {
    this.entry(specModelId)
    const recorded = this.snapshot.generations[specModelId]
    if (!recorded) {
      throw new Refusal(422, 'the static demo holds only the exercises recorded for the derived specs of the experiment cases, and no music model runs in it.')
    }
    if (!this.unchanged(specModelId)) {
      throw new Refusal(422, 'this spec, or a model it refers to, was changed in this session, and the static demo holds only the exercise recorded for the original one.')
    }
    return copy(recorded)
  }
}
