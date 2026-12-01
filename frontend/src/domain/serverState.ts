import type { GeneratorServer } from '../api/types'

/** What is asked of the model: the words that say what its state means for the person. */
const TASKS = {
  generation: { next: 'la prossima generazione', ready: 'la generazione parte subito', slow: 'la generazione sarà lenta' },
  rule: { next: 'la prossima proposta', ready: 'la proposta parte subito', slow: 'la proposta sarà lenta' },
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
      text: `Server raggiungibile; il modello non è in memoria: ${words.next} aspetta che venga caricato, anche un paio di minuti.`,
    }
  }
  const until = server.loadedUntil ? new Date(server.loadedUntil) : null
  const kept =
    until && !Number.isNaN(until.getTime()) && until > now
      ? ` Resta in memoria fino alle ${until.toLocaleTimeString('it', { hour: '2-digit', minute: '2-digit' })}.`
      : ''
  return server.gpu
    ? { tone: 'ok', text: `Server raggiungibile, modello in memoria sulla GPU: ${words.ready}.${kept}` }
    : { tone: 'slow', text: `Server raggiungibile, modello in memoria ma non tutto sulla GPU: ${words.slow}.${kept}` }
}
