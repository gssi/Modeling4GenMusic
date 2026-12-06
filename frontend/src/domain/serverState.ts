import type { GeneratorServer } from '../api/types'

/** What is asked of the model: the words that say what its state means for the person. */
const TASKS = {
  generation: { next: 'the next generation', ready: 'generation starts at once', slow: 'generation will be slow' },
  rule: { next: 'the next proposal', ready: 'the proposal starts at once', slow: 'the proposal will be slow' },
}

/** The state of the server that runs the model, in a sentence: what the next request will find. */
export function serverState(
  server: GeneratorServer,
  task: keyof typeof TASKS = 'generation',
  now = new Date(),
): { tone: 'ok' | 'wait' | 'slow'; text: string } {
  const words = TASKS[task]
  if (!server.loaded) {
    return {
      tone: 'wait',
      text: `Server reachable; the model is not in memory: ${words.next} waits for it to load, up to a couple of minutes.`,
    }
  }
  const until = server.loadedUntil ? new Date(server.loadedUntil) : null
  const kept =
    until && !Number.isNaN(until.getTime()) && until > now
      ? ` It stays in memory until ${until.toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit' })}.`
      : ''
  return server.gpu
    ? { tone: 'ok', text: `Server reachable, model in memory on the GPU: ${words.ready}.${kept}` }
    : { tone: 'slow', text: `Server reachable, model in memory but not all on the GPU: ${words.slow}.${kept}` }
}
