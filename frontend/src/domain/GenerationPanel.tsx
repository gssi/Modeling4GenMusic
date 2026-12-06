import { useEffect } from 'react'
import type { GenerationReport } from '../api/types'
import { useStudio } from '../app/store'
import { allObjects } from '../editor/modelOps'
import { ScorePlayer } from './ScorePlayer'
import { serverState } from './serverState'

/** General MIDI program for each instrument of the profile metamodel. */
const MIDI_PROGRAMS: Record<string, number> = { PIANO: 0, GUITAR: 24, FLUTE: 73 }

function Checks({ report }: { report: GenerationReport }) {
  return (
    <ul className="check-list">
      {report.checks.map((check) => (
        <li key={check.name + check.message} className={check.passed ? 'is-ok' : check.blocking ? 'is-bad' : 'is-note'}>
          <span className="check-state">{check.passed ? 'Passed' : check.blocking ? 'Failed' : 'To review'}</span>
          <span>{check.message || check.name}</span>
        </li>
      ))}
    </ul>
  )
}

/** For a derived spec: asks a generator for an exercise, shows it in notation and reports how it meets the spec. */
export function GenerationPanel({ modelId }: { modelId: string }) {
  const model = useStudio((s) => s.open[modelId])
  const result = useStudio((s) => s.generations[modelId])
  const generating = useStudio((s) => s.generating === modelId)
  const generators = useStudio((s) => s.generators)
  const generatorId = useStudio((s) => s.generatorId)
  const { generate, loadGenerators, chooseGenerator } = useStudio.getState()

  // Read again when a generation ends: by then the model is in memory, or the server is gone.
  useEffect(() => {
    if (!generating) void loadGenerators()
  }, [loadGenerators, generating])

  const render = allObjects(model.doc.roots).find((o) => o.eClass === 'RenderConstraint')
  const scale = Number(render?.attributes.staffScale ?? 1) || 1
  const program = MIDI_PROGRAMS[String(model.doc.roots[0]?.attributes.instrument)] ?? 0
  const chosen = generators.find((g) => g.id === generatorId)
  const attempts = result?.attempts ?? []
  const discarded = attempts.filter((a) => a.abc !== result?.abc)
  const meta = result?.metadata ?? {}

  return (
    <div className="form-view">
      <section>
        <h2>Exercise</h2>
        <fieldset className="generator-choice">
          <legend>Who writes the exercise</legend>
          {generators.length === 0 && <p className="hint">Cannot read the list of generators from the server.</p>}
          {generators.map((g) => (
            <label key={g.id} className={g.available ? undefined : 'is-unavailable'}>
              <input
                type="radio"
                name="generator"
                value={g.id}
                checked={g.id === generatorId}
                disabled={!g.available}
                onChange={() => chooseGenerator(g.id)}
              />
              <span>
                <strong>{g.label}</strong>
                {g.id === 'mock' && <span className="hint"> Always the same test piece, whatever the spec.</span>}
                {g.model && (
                  <span className="hint">
                    {' '}
                    {g.server?.remote ? `Music model on a remote server (${g.server.host})` : 'Local music model'}: {g.model}.
                  </span>
                )}
                {!g.available && g.reason && <span className="generator-reason"> Not available. {g.reason}.</span>}
                {g.available && g.server && (
                  <span className={`generator-server is-${serverState(g.server).tone}`} role="status">
                    {serverState(g.server).text}
                  </span>
                )}
              </span>
            </label>
          ))}
        </fieldset>
        <div className="form-add">
          <button type="button" className="primary" onClick={() => void generate(modelId)} disabled={generating || !chosen?.available}>
            {generating ? 'Generating…' : result ? 'Generate again' : 'Generate exercise'}
          </button>
          <button type="button" onClick={() => void loadGenerators()} disabled={generating}>
            Recheck the generators
          </button>
        </div>
        {generating && chosen?.model && (
          <p className="hint" role="status">
            The model writes and the exercise is checked; if it does not meet the spec, it tries again.{' '}
            {chosen.server && !chosen.server.loaded
              ? 'It must be loaded into memory first: this can take a couple of minutes.'
              : 'This can take a few tens of seconds.'}
          </p>
        )}
      </section>

      {result && (
        <>
          <section>
            <h2>Score</h2>
            <p className="hint">
              {meta.generator === 'mock' ? 'Test piece.' : `Written by ${String(meta.model ?? meta.generator)}.`}
              {typeof meta.attempts === 'number' && meta.attempts > 1 && ` Chosen among ${meta.attempts} attempts.`}
              {typeof meta.seconds === 'number' && meta.generator !== 'mock' && ` Time: ${meta.seconds} seconds.`}
              {scale !== 1 && ` Staff magnified ${scale} times, as the rendering constraint requires.`}
            </p>
            <ScorePlayer abc={result.abc} scale={scale} program={program} label="Score of the generated exercise" />
            <details>
              <summary>ABC text</summary>
              <pre className="abc-source">{result.abc}</pre>
            </details>
          </section>

          <section>
            <h2>Check against the spec</h2>
            <p className={`verdict ${result.report.valid ? 'is-ok' : 'is-bad'}`} role="status">
              {!result.report.valid
                ? attempts.length > 1
                  ? `Not valid: none of the ${attempts.length} attempts passes all the required checks. This is the best one.`
                  : 'Not valid: at least one required check is not passed.'
                : result.report.checks.every((c) => c.passed)
                  ? 'Valid: the exercise passes all the checks.'
                  : 'Valid: the required checks are passed, but there is something to review.'}
            </p>
            <Checks report={result.report} />
          </section>

          {discarded.length > 0 && (
            <section>
              <h2>Discarded attempts</h2>
              {discarded.map((attempt, index) => (
                <details key={index} className="attempt">
                  <summary>
                    Discarded attempt {index + 1}: {attempt.report.checks.filter((c) => c.blocking && !c.passed).length} required checks failed
                  </summary>
                  <Checks report={attempt.report} />
                  <pre className="abc-source">{attempt.abc}</pre>
                </details>
              ))}
            </section>
          )}
        </>
      )}
    </div>
  )
}
