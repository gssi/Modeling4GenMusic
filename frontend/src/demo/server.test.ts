import { describe, expect, it } from 'vitest'
import type { Diagnostic, ModelDocument, ModelObject } from '../api/types'
import { DemoServer, type RecordedModel, type Snapshot } from './server'

const object = (id: string, model?: string): ModelObject => ({
  id,
  eClass: 'Thing',
  attributes: { value: 1 },
  contents: {},
  references: model ? { cites: [{ model, id: 'root' }] } : {},
})

const warning: Diagnostic = { id: 'intent#Slow@root', modelId: 'intent', elementId: 'root', severity: 'WARNING', constraint: 'Slow', message: 'Too slow', fixes: [] }

function recorded(id: string, cites?: string, diagnostics: Diagnostic[] = []): RecordedModel {
  return {
    document: { id, name: id, metamodel: 'http://test', folder: 'Cases/One', version: 1, roots: [object('root', cites)] },
    layout: {},
    versions: [{ version: 1, name: id, savedAt: '2026-01-01T00:00:00Z', origin: 'IMPORTED' }],
    xmi: `<xmi id="${id}"/>`,
    diagnostics,
  }
}

const snapshot = {
  metamodels: [{ nsURI: 'http://test', prefix: 't', name: 'test' }],
  descriptors: { t: { nsURI: 'http://test', prefix: 't', name: 'test', classes: [], enums: [] } },
  models: {
    profile: recorded('profile'),
    intent: recorded('intent', 'profile', [warning]),
    derived: recorded('derived', 'profile'),
    weaving: recorded('weaving', 'derived'),
  },
  folders: ['Cases', 'Cases/One'],
  rules: [],
  transformation: {},
  metrics: [],
  derivations: [{ learnerModelId: 'profile', teacherIntentModelId: 'intent', derivedSpecModelId: 'derived', weavingModelId: 'weaving', diagnostics: [warning] }],
  generations: { derived: { abc: 'X:1', metadata: { model: 'some-model' }, report: { valid: true, checks: [] } } },
} as unknown as Snapshot

const server = () => new DemoServer(snapshot, () => '2026-02-02T00:00:00Z')
const get = (s: DemoServer, path: string) => s.handle({ method: 'GET', path })
const send = (s: DemoServer, method: string, path: string, body?: unknown) => s.handle({ method, path, body })
const message = (response: { body?: unknown }) => (response.body as { message: string }).message

/** Saves `id` with a changed value, as the editor does. */
function edit(s: DemoServer, id: string) {
  const doc = get(s, `/models/${id}`).body as ModelDocument
  doc.roots[0].attributes.value = 2
  return send(s, 'PUT', `/models/${id}`, doc)
}

describe('the recorded workspace', () => {
  it('lists the models by name and reads one with its content', () => {
    const s = server()
    expect((get(s, '/models').body as ModelDocument[]).map((m) => m.id)).toEqual(['derived', 'intent', 'profile', 'weaving'])
    expect((get(s, '/models').body as ModelDocument[])[0]).not.toHaveProperty('roots')
    expect((get(s, '/models/intent').body as ModelDocument).roots[0].references.cites[0].model).toBe('profile')
    expect(get(s, '/models/missing').status).toBe(404)
    expect(get(s, '/metamodels/t').status).toBe(200)
    expect(get(s, '/folders').body).toEqual(['Cases', 'Cases/One'])
  })

  it('hands over the recorded XMI until the model is changed', () => {
    const s = server()
    expect(s.xmi('profile')).toBe('<xmi id="profile"/>')
    edit(s, 'profile')
    expect(s.xmi('profile')).toBeUndefined()
  })
})

describe('changes of the session', () => {
  it('saves a new version and refuses a stale one', () => {
    const s = server()
    const stale = get(s, '/models/profile').body as ModelDocument
    const saved = edit(s, 'profile')
    expect(saved.status).toBe(200)
    expect((saved.body as ModelDocument).version).toBe(2)
    expect(send(s, 'PUT', '/models/profile', stale).status).toBe(409)
    expect((get(s, '/models/profile/versions').body as { version: number; origin: string }[]).map((v) => [v.version, v.origin])).toEqual([
      [2, 'SAVED'],
      [1, 'IMPORTED'],
    ])
  })

  it('restores a past version as a new one', () => {
    const s = server()
    edit(s, 'profile')
    const restored = send(s, 'POST', '/models/profile/versions/1/restore').body as ModelDocument
    expect(restored.version).toBe(3)
    expect(restored.roots[0].attributes.value).toBe(1)
    expect(send(s, 'POST', '/models/profile/versions/3/restore').status).toBe(400)
  })

  it('creates a model with an id of its own, also with a content', () => {
    const s = server()
    const first = send(s, 'POST', '/models', { metamodel: 'http://test', name: 'Profilé', folder: ' New / Place ' })
    expect(first.status).toBe(201)
    expect(first.body).toMatchObject({ id: 'profile-2', version: 1, folder: 'New/Place', roots: [] })
    const second = send(s, 'POST', '/models', { metamodel: 'http://test', name: 'From text', roots: [object('root')] }).body as ModelDocument
    expect(second.roots).toHaveLength(1)
    expect(get(s, '/folders').body).toContain('New/Place')
    expect(send(s, 'POST', '/models', { metamodel: 'http://other', name: 'x' }).status).toBe(400)
  })

  it('renames, moves and deletes models and folders', () => {
    const s = server()
    expect(send(s, 'PUT', '/models/profile/name', { name: 'Giulia' }).body).toMatchObject({ name: 'Giulia', version: 1 })
    expect(send(s, 'PUT', '/folders', { from: 'Cases', to: 'Archive' }).body).toEqual({ path: 'Archive' })
    expect((get(s, '/models/intent').body as ModelDocument).folder).toBe('Archive/One')
    expect(s.handle({ method: 'DELETE', path: '/folders', query: { path: 'Archive' } }).status).toBe(409)
    expect(s.handle({ method: 'DELETE', path: '/folders', query: { path: 'Archive', recursive: 'true' } }).status).toBe(204)
    expect(get(s, '/models').body).toEqual([])
    expect(get(s, '/folders').body).toEqual([])
  })
})

describe('what is only recorded', () => {
  it('gives the recorded validation, and says so when the model or one it cites was changed', () => {
    const s = server()
    expect(send(s, 'POST', '/models/intent/validate').body).toEqual([warning])
    edit(s, 'profile')
    for (const id of ['profile', 'intent']) {
      expect(send(s, 'POST', `/models/${id}/validate`).body).toMatchObject([{ severity: 'INFO', constraint: 'StaticDemo', elementId: null }])
    }
  })

  it('derives the recorded pair again, bringing back the derived models', () => {
    const s = server()
    edit(s, 'derived')
    send(s, 'DELETE', '/models/weaving')
    const result = send(s, 'POST', '/derivations', { learnerModelId: 'profile', teacherIntentModelId: 'intent' })
    expect(result.body).toEqual({ derivedSpecModelId: 'derived', weavingModelId: 'weaving', diagnostics: [warning] })
    expect(get(s, '/models/derived').body).toMatchObject({ version: 3, roots: [{ attributes: { value: 1 } }] })
    expect(get(s, '/models/weaving').body).toMatchObject({ version: 1 })
    expect(s.xmi('derived')).toBeDefined()
  })

  it('does not derive from changed models or from another pair', () => {
    const s = server()
    expect(send(s, 'POST', '/derivations', { learnerModelId: 'profile', teacherIntentModelId: 'derived' }).status).toBe(422)
    edit(s, 'profile')
    const refused = send(s, 'POST', '/derivations', { learnerModelId: 'profile', teacherIntentModelId: 'intent' })
    expect(refused.status).toBe(422)
    expect(message(refused)).toContain('changed in this session')
  })

  it('gives the recorded exercise of an unchanged spec only', () => {
    const s = server()
    expect(get(s, '/generations/generators').body).toMatchObject([{ id: 'recorded', available: true, isDefault: true }])
    expect(send(s, 'POST', '/generations', { specModelId: 'derived' }).body).toMatchObject({ abc: 'X:1' })
    expect(send(s, 'POST', '/generations', { specModelId: 'intent' }).status).toBe(422)
    edit(s, 'profile')
    expect(send(s, 'POST', '/generations', { specModelId: 'derived' }).status).toBe(422)
  })

  it('refuses what needs the server', () => {
    const s = server()
    for (const [method, path] of [
      ['POST', '/models/import'],
      ['POST', '/models/intent/fixes'],
      ['PUT', '/rules/intent.evl'],
      ['POST', '/rules/intent.evl/check'],
      ['PUT', '/derivations/script'],
      ['POST', '/assistant/rules'],
    ]) {
      const refused = send(s, method, path, {})
      expect([path, refused.status]).toEqual([path, 501])
      expect(message(refused)).toContain('not available in the static demo')
    }
    expect(get(s, '/assistant').body).toMatchObject({ available: false })
  })
})
