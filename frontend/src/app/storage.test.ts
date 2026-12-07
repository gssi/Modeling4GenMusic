import { afterEach, describe, expect, it, vi } from 'vitest'
import { readStored, writeStored } from './storage'

afterEach(() => vi.unstubAllGlobals())

function denied(): never {
  throw new DOMException('The operation is insecure.', 'SecurityError')
}

describe('storage', () => {
  it('uses the storage of the browser', () => {
    const kept = new Map<string, string>()
    vi.stubGlobal('localStorage', { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => kept.set(key, value) })

    writeStored('browser', 'a')

    expect(kept.get('browser')).toBe('a')
    expect(readStored('browser')).toBe('a')
    expect(readStored('never-written')).toBeNull()
  })

  it('keeps the values in the page when the browser refuses its storage', () => {
    // as in a sandboxed frame, where reading the property itself throws
    Object.defineProperty(globalThis, 'localStorage', { get: denied, configurable: true })
    try {
      expect(readStored('refused')).toBeNull()
      writeStored('refused', 'b')
      expect(readStored('refused')).toBe('b')
    } finally {
      Reflect.deleteProperty(globalThis, 'localStorage')
    }
  })

  it('keeps the values in the page when the storage is full', () => {
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: denied })

    writeStored('full', 'c')

    expect(readStored('full')).toBe('c')
  })
})
