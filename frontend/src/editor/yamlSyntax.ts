import { type Document, LineCounter, type Node, type Scalar, type YAMLMap, isMap, isScalar, isSeq, parseAllDocuments, stringify } from 'yaml'
import type { AttributeDescriptor, AttributeValue, ClassDescriptor, ModelObject, Ref, ReferenceDescriptor, TypeRef } from '../api/types'
import { type Metamodels, concreteClasses, conformsTo, findClass, canBeRoot } from './metamodel'
import { allObjects, uniqueId } from './modelOps'

/**
 * The textual syntax of a model: YAML driven by the metamodel. An object is a mapping with the reserved
 * keys `class` and `id`; the other keys are its attributes, its contained objects (nested) and its
 * references (the id of the target, `model#id` when it lives in another model). No layout is written.
 */

export interface TextProblem {
  line: number
  column: number
  reason: string
}

export type TextResult =
  | { ok: true; roots: ModelObject[]; /** Line where each object starts, by id. */ lines: Record<string, number> }
  | { ok: false; problems: TextProblem[] }

export type FileResult =
  | { ok: true; metamodel: string; name?: string; role?: string; roots: ModelObject[] }
  | { ok: false; problems: TextProblem[] }

const CLASS = 'class'
const ID = 'id'

/** Concrete classes of the model's metamodel that can stand where `expected` is required. */
function candidates(metamodels: Metamodels, nsURI: string, expected: TypeRef): ClassDescriptor[] {
  const metamodel = metamodels[nsURI]
  if (!metamodel) return []
  return concreteClasses(metamodel).filter((c) => conformsTo(metamodels, { metamodel: nsURI, name: c.name }, expected))
}

function rootClasses(metamodels: Metamodels, nsURI: string): ClassDescriptor[] {
  const metamodel = metamodels[nsURI]
  if (!metamodel) return []
  return concreteClasses(metamodel).filter((c) => canBeRoot(metamodels, metamodel, c.name))
}

// ---- writing

function refText(ref: Ref): string | Record<string, string> {
  if (ref.id.includes('#') || ref.model?.includes('#')) return ref.model ? { model: ref.model, id: ref.id } : { id: ref.id }
  return ref.model ? `${ref.model}#${ref.id}` : ref.id
}

function plain(object: ModelObject, expected: TypeRef | null, metamodels: Metamodels, nsURI: string): Record<string, unknown> {
  const descriptor = findClass(metamodels, { metamodel: nsURI, name: object.eClass })
  const out: Record<string, unknown> = {}
  const implied = expected ? candidates(metamodels, nsURI, expected) : []
  if (!(implied.length === 1 && implied[0].name === object.eClass)) out[CLASS] = object.eClass
  out[ID] = object.id

  const attributeOrder = [...(descriptor?.attributes.map((a) => a.name) ?? []), ...Object.keys(object.attributes)]
  for (const name of attributeOrder) {
    if (name in out || object.attributes[name] === undefined) continue
    out[name] = object.attributes[name]
  }

  const single = (name: string) => descriptor?.references.find((r) => r.name === name)?.upper === 1
  const featureOrder = [
    ...(descriptor?.references.map((r) => r.name) ?? []),
    ...Object.keys(object.contents),
    ...Object.keys(object.references),
  ]
  for (const name of featureOrder) {
    if (name in out) continue
    const children = object.contents[name]
    const refs = object.references[name]
    if (children?.length) {
      const target = descriptor?.references.find((r) => r.name === name)?.target ?? null
      const items = children.map((child) => plain(child, target, metamodels, nsURI))
      out[name] = single(name) && items.length === 1 ? items[0] : items
    } else if (refs?.length) {
      const items = refs.map(refText)
      out[name] = single(name) && items.length === 1 ? items[0] : items
    }
  }
  return out
}

/** The text of a model. Reading it back with `fromYaml` gives the same objects. */
export function toYaml(roots: ModelObject[], metamodels: Metamodels, nsURI: string): string {
  if (!roots.length) return ''
  const items = roots.map((root) => plain(root, null, metamodels, nsURI))
  return stringify(items.length === 1 ? items[0] : items, { lineWidth: 0 })
}

// ---- reading

interface Reading {
  metamodels: Metamodels
  nsURI: string
  counter: LineCounter
  problems: TextProblem[]
  /** Objects written without an id, which get one when every written id is known. */
  unnamed: ModelObject[]
  lines: Map<ModelObject, number>
  ids: Map<string, Node>
  localRefs: { id: string; node: Node }[]
}

function report(reading: Reading, node: Node | null | undefined, reason: string) {
  const at = reading.counter.linePos(node?.range?.[0] ?? 0)
  reading.problems.push({ line: at.line, column: at.col, reason })
}

const list = (names: string[]) => names.map((n) => `«${n}»`).join(', ')

/** The text of a scalar as it was written, so that `key: 5` can be read as the string "5". */
const written = (node: Scalar): string => (typeof node.value === 'string' ? node.value : (node.source ?? String(node.value)))

function readAttribute(reading: Reading, descriptor: AttributeDescriptor, node: Node): AttributeValue | undefined {
  if (!isScalar(node)) {
    report(reading, node, `«${descriptor.name}» è un attributo: vuole un solo valore, non una lista o una mappa.`)
    return undefined
  }
  const value = node.value
  if (value === null || value === undefined) return undefined
  switch (descriptor.type) {
    case 'string':
      return written(node)
    case 'int':
      if (typeof value === 'number' && Number.isInteger(value)) return value
      report(reading, node, `«${descriptor.name}» vuole un numero intero.`)
      return undefined
    case 'double':
      if (typeof value === 'number' && Number.isFinite(value)) return value
      report(reading, node, `«${descriptor.name}» vuole un numero.`)
      return undefined
    case 'boolean':
      if (typeof value === 'boolean') return value
      report(reading, node, `«${descriptor.name}» vuole true oppure false.`)
      return undefined
    case 'enum': {
      const literal = written(node)
      if (!descriptor.literals?.length || descriptor.literals.includes(literal)) return literal
      report(reading, node, `«${literal}» non è un valore di «${descriptor.name}». Valori ammessi: ${descriptor.literals.join(', ')}.`)
      return undefined
    }
  }
}

function readRef(reading: Reading, node: Node): Ref | undefined {
  if (isScalar(node) && node.value !== null && node.value !== undefined) {
    const text = written(node)
    const hash = text.indexOf('#')
    if (hash < 0) {
      reading.localRefs.push({ id: text, node })
      return { id: text }
    }
    const model = text.slice(0, hash)
    const id = text.slice(hash + 1)
    if (model && id) return { model, id }
    report(reading, node, 'Un riferimento a un altro modello si scrive «modello#id».')
    return undefined
  }
  if (isMap(node)) {
    const id = node.get(ID, true)
    const model = node.get('model', true)
    if (isScalar(id) && id.value !== null) {
      if (isScalar(model) && model.value !== null) return { model: written(model), id: written(id) }
      reading.localRefs.push({ id: written(id), node })
      return { id: written(id) }
    }
  }
  report(reading, node, 'Un riferimento è l’id dell’elemento, oppure «modello#id» se sta in un altro modello.')
  return undefined
}

const items = (node: Node): Node[] => (isSeq(node) ? (node.items as Node[]) : [node])

function readFeature(reading: Reading, object: ModelObject, descriptor: ReferenceDescriptor, node: Node) {
  if (isScalar(node) && (node.value === null || node.value === undefined)) return
  const entries = items(node)
  if (descriptor.upper > 0 && entries.length > descriptor.upper) {
    report(reading, node, `«${descriptor.name}» ammette al massimo ${descriptor.upper === 1 ? 'un elemento' : `${descriptor.upper} elementi`}.`)
    return
  }
  if (descriptor.containment) {
    const children: ModelObject[] = []
    for (const entry of entries) {
      const child = isMap(entry) ? readObject(reading, entry, descriptor.target) : undefined
      if (child) children.push(child)
      else if (!isMap(entry)) report(reading, entry, `«${descriptor.name}» contiene elementi: ognuno è una mappa con le sue chiavi.`)
    }
    if (children.length) object.contents[descriptor.name] = children
  } else {
    const refs: Ref[] = []
    for (const entry of entries) {
      const ref = readRef(reading, entry)
      if (ref) refs.push(ref)
    }
    if (refs.length) object.references[descriptor.name] = refs
  }
}

function resolveClass(reading: Reading, node: YAMLMap, expected: TypeRef | null): ClassDescriptor | undefined {
  const { metamodels, nsURI } = reading
  const possible = expected ? candidates(metamodels, nsURI, expected) : rootClasses(metamodels, nsURI)
  const names = possible.map((c) => c.name)
  const classNode = node.get(CLASS, true)
  if (!classNode || (isScalar(classNode) && classNode.value === null)) {
    if (possible.length === 1) return possible[0]
    report(reading, node, possible.length ? `Manca «class». Qui può stare: ${list(names)}.` : 'Manca «class».')
    return undefined
  }
  if (!isScalar(classNode)) {
    report(reading, classNode, '«class» è il nome di una classe del metamodello.')
    return undefined
  }
  const name = written(classNode)
  const descriptor = findClass(metamodels, { metamodel: nsURI, name })
  if (!descriptor) {
    const known = concreteClasses(metamodels[nsURI] ?? { nsURI, prefix: '', name: '', classes: [], enums: [] }).map((c) => c.name)
    report(reading, classNode, `La classe «${name}» non esiste nel metamodello. ${expected && names.length ? `Qui può stare: ${list(names)}.` : `Classi: ${list(known)}.`}`)
    return undefined
  }
  if (descriptor.abstract) {
    report(reading, classNode, `«${name}» è una classe astratta. ${names.length ? `Qui può stare: ${list(names)}.` : ''}`.trim())
    return undefined
  }
  if (expected && !conformsTo(metamodels, { metamodel: nsURI, name }, expected)) {
    report(reading, classNode, `Qui non può stare un elemento «${name}». ${names.length ? `Può stare: ${list(names)}.` : ''}`.trim())
    return undefined
  }
  return descriptor
}

function readObject(reading: Reading, node: YAMLMap, expected: TypeRef | null): ModelObject | undefined {
  const descriptor = resolveClass(reading, node, expected)
  if (!descriptor) return undefined
  const object: ModelObject = { id: '', eClass: descriptor.name, attributes: {}, contents: {}, references: {} }
  reading.lines.set(object, reading.counter.linePos(node.range?.[0] ?? 0).line)

  let named = false
  for (const pair of node.items) {
    const key = pair.key as Node
    const value = pair.value as Node | null
    if (!isScalar(key)) {
      report(reading, key, 'Le chiavi sono nomi di attributi e riferimenti.')
      continue
    }
    const name = written(key)
    if (name === CLASS) continue
    if (name === ID) {
      if (isScalar(value) && value.value !== null && value.value !== undefined && written(value).trim()) {
        const id = written(value).trim()
        if (/\s/.test(id)) {
          report(reading, value, 'Un id non può contenere spazi.')
        } else if (reading.ids.has(id)) {
          report(reading, value, `L’id «${id}» è già usato da un altro elemento.`)
        } else {
          object.id = id
          reading.ids.set(id, value)
          named = true
        }
      } else if (value && !isScalar(value)) {
        report(reading, value, '«id» è un nome senza spazi.')
      }
      continue
    }
    const attribute = descriptor.attributes.find((a) => a.name === name)
    const feature = descriptor.references.find((r) => r.name === name)
    if (attribute && value) {
      if (attribute.upper !== 1) {
        report(reading, key, `«${name}» ha più valori: non si può scrivere in questa vista.`)
        continue
      }
      const read = readAttribute(reading, attribute, value)
      if (read !== undefined) object.attributes[name] = read
    } else if (feature && value) {
      readFeature(reading, object, feature, value)
    } else if (!attribute && !feature) {
      const allowed = [...descriptor.attributes.map((a) => a.name), ...descriptor.references.map((r) => r.name)]
      report(reading, key, `«${name}» non è una chiave di «${descriptor.name}». Chiavi ammesse: ${list([CLASS, ID, ...allowed])}.`)
    }
  }
  if (!named) reading.unnamed.push(object)
  return object
}

function readDocument(document: Document, counter: LineCounter, metamodels: Metamodels, nsURI: string, previous: ModelObject[]): TextResult {
  const reading: Reading = { metamodels, nsURI, counter, problems: [], unnamed: [], lines: new Map(), ids: new Map(), localRefs: [] }
  for (const error of document.errors) {
    const at = counter.linePos(error.pos[0])
    reading.problems.push({ line: at.line, column: at.col, reason: `YAML non valido: ${error.message}` })
  }
  if (reading.problems.length) return { ok: false, problems: reading.problems }

  const roots: ModelObject[] = []
  const content = document.contents
  if (content && !(isScalar(content) && (content.value === null || content.value === ''))) {
    for (const entry of items(content)) {
      const root = isMap(entry) ? readObject(reading, entry, null) : undefined
      if (root) roots.push(root)
      else if (!isMap(entry)) report(reading, entry, 'Un elemento è una mappa: «class», «id» e poi le sue chiavi.')
    }
  }
  for (const { id, node } of reading.localRefs) {
    if (!reading.ids.has(id)) report(reading, node, `Nel modello non c’è un elemento con id «${id}». Per un altro modello scrivi «modello#id».`)
  }
  if (reading.problems.length) return { ok: false, problems: reading.problems.sort((a, b) => a.line - b.line || a.column - b.column) }

  for (const object of reading.unnamed) object.id = uniqueId(roots, object.eClass)

  // A reference the server marked as unresolved stays marked: the text does not say it.
  const unresolved = new Set<string>()
  for (const object of allObjects(previous)) {
    for (const refs of Object.values(object.references)) {
      for (const ref of refs) if (ref.unresolved) unresolved.add(`${ref.model ?? ''}#${ref.id}`)
    }
  }
  if (unresolved.size) {
    for (const object of allObjects(roots)) {
      for (const refs of Object.values(object.references)) {
        for (const ref of refs) if (unresolved.has(`${ref.model ?? ''}#${ref.id}`)) ref.unresolved = true
      }
    }
  }

  const lines: Record<string, number> = {}
  for (const [object, line] of reading.lines) lines[object.id] = line
  return { ok: true, roots, lines }
}

function parse(text: string) {
  const counter = new LineCounter()
  const parsed = parseAllDocuments(text, { lineCounter: counter, prettyErrors: false })
  const documents = Array.isArray(parsed) ? (parsed as Document[]) : []
  return { counter, documents }
}

/**
 * Reads the text of a model. `previous` are the objects the text was written from, when there are any:
 * they only give back what the text does not carry.
 */
export function fromYaml(text: string, metamodels: Metamodels, nsURI: string, previous: ModelObject[] = []): TextResult {
  const { counter, documents } = parse(text)
  if (!documents.length) return { ok: true, roots: [], lines: {} }
  if (documents.length > 1) {
    const at = counter.linePos(documents[1].range?.[0] ?? 0)
    return { ok: false, problems: [{ line: at.line, column: at.col, reason: 'Il testo di un modello è un solo documento: togli il separatore «---».' }] }
  }
  return readDocument(documents[0], counter, metamodels, nsURI, previous)
}

// ---- files

/** The text of a model as a file: a first document that says what it is, then the model. */
export function toYamlFile(
  doc: { name: string; metamodel: string; role?: string; roots: ModelObject[] },
  metamodels: Metamodels,
): string {
  const header: Record<string, string> = { metamodel: doc.metamodel, name: doc.name }
  if (doc.role) header.role = doc.role
  return `${stringify(header, { lineWidth: 0 })}---\n${toYaml(doc.roots, metamodels, doc.metamodel)}`
}

/** Metamodels that have a concrete class with the name the first object of the document declares. */
function metamodelsOf(document: Document, metamodels: Metamodels): string[] {
  const first = isSeq(document.contents) ? document.contents.items[0] : document.contents
  const name = isMap(first) ? first.get(CLASS) : undefined
  if (typeof name !== 'string') return []
  return Object.values(metamodels)
    .filter((m) => concreteClasses(m).some((c) => c.name === name))
    .map((m) => m.nsURI)
}

export function fromYamlFile(text: string, metamodels: Metamodels): FileResult {
  const { counter, documents } = parse(text)
  const fail = (reason: string, offset = 0): FileResult => {
    const at = counter.linePos(offset)
    return { ok: false, problems: [{ line: at.line, column: at.col, reason }] }
  }
  if (!documents.length) return fail('Il file è vuoto.')
  if (documents.length > 2) return fail('Il file ha più di due documenti: ci si aspetta l’intestazione e il modello.', documents[2].range?.[0] ?? 0)

  let header: { metamodel?: unknown; name?: unknown; role?: unknown } = {}
  const body = documents[documents.length - 1]
  if (documents.length === 2) {
    const first = documents[0]
    if (first.errors.length) return fail(`YAML non valido: ${first.errors[0].message}`, first.errors[0].pos[0])
    if (!isMap(first.contents)) return fail('L’intestazione del file è una mappa con «metamodel», «name» e «role».')
    header = first.toJS() as typeof header
  }

  let metamodel = typeof header.metamodel === 'string' ? header.metamodel : undefined
  if (metamodel && !metamodels[metamodel]) return fail(`Il metamodello «${metamodel}» non è tra quelli caricati.`)
  if (!metamodel) {
    if (body.errors.length) return fail(`YAML non valido: ${body.errors[0].message}`, body.errors[0].pos[0])
    const found = metamodelsOf(body, metamodels)
    if (found.length !== 1) {
      return fail(
        'Non so a quale metamodello appartiene il file: aggiungi in testa un documento con «metamodel: …», seguito da «---».',
        body.range?.[0] ?? 0,
      )
    }
    metamodel = found[0]
  }

  const read = readDocument(body, counter, metamodels, metamodel, [])
  if (!read.ok) return read
  return {
    ok: true,
    metamodel,
    name: typeof header.name === 'string' && header.name.trim() ? header.name.trim() : undefined,
    role: typeof header.role === 'string' && header.role.trim() ? header.role.trim() : undefined,
    roots: read.roots,
  }
}
