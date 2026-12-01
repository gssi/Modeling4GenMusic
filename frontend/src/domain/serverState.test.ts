import { describe, expect, it } from 'vitest'
import type { GeneratorServer } from '../api/types'
import { serverState } from './serverState'

const server = (over: Partial<GeneratorServer>): GeneratorServer => ({ host: 'x.trycloudflare.com', remote: true, loaded: false, gpu: false, loadedUntil: null, ...over })

describe('state of the server that runs the model', () => {
  const now = new Date('2026-11-30T16:00:00Z')

  it('warns that a model not in memory must load first', () => {
    const state = serverState(server({}), 'generation', now)
    expect(state.tone).toBe('wait')
    expect(state.text).toContain('non è in memoria')
  })

  it('says that a model on the GPU answers at once, and until when it stays', () => {
    const state = serverState(server({ loaded: true, gpu: true, loadedUntil: '2026-11-30T16:27:00Z' }), 'generation', now)
    expect(state.tone).toBe('ok')
    expect(state.text).toContain('sulla GPU')
    expect(state.text).toMatch(/fino alle \d{2}:27\./)
  })

  it('leaves out a time that is past or cannot be read', () => {
    expect(serverState(server({ loaded: true, gpu: true, loadedUntil: '2026-11-30T15:00:00Z' }), 'generation', now).text).not.toContain('fino alle')
    expect(serverState(server({ loaded: true, gpu: true, loadedUntil: 'never' }), 'generation', now).text).not.toContain('fino alle')
  })

  it('warns when the model is not all on the GPU', () => {
    expect(serverState(server({ loaded: true, gpu: false }), 'generation', now).tone).toBe('slow')
  })

  it('speaks of proposals for the rule assistant', () => {
    expect(serverState(server({}), 'rule', now).text).toContain('la prossima proposta')
    expect(serverState(server({ loaded: true, gpu: true }), 'rule', now).text).toContain('la proposta parte subito')
  })
})
