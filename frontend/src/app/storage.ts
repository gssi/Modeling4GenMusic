/**
 * What the studio remembers between visits, kept in the storage of the browser. Where the browser
 * denies it (a sandboxed frame, a private window, no room left) the values are kept in the page
 * instead: they last until it is reloaded, and nothing fails.
 */

const memory = new Map<string, string>()

export function readStored(key: string): string | null {
  try {
    return localStorage.getItem(key) ?? memory.get(key) ?? null
  } catch {
    // even naming the storage can be refused
    return memory.get(key) ?? null
  }
}

export function writeStored(key: string, value: string): void {
  try {
    localStorage.setItem(key, value)
    memory.delete(key)
  } catch {
    memory.set(key, value)
  }
}
