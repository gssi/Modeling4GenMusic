/** Read-only picture of the process: inputs, derivation, derived spec, and the phases still to come. */
export function PipelineView({ done }: { done: boolean }) {
  const arrow = (
    <svg className="pipeline-arrow" viewBox="0 0 40 16" aria-hidden="true">
      <path d="M0 8 H34 M27 2 L35 8 L27 14" fill="none" stroke="currentColor" strokeWidth="1.75" />
    </svg>
  )
  return (
    <figure className="pipeline" aria-label="Process from the learner’s description to the exercise">
      <ol>
        <li className="pipeline-inputs">
          <span className="pipeline-box">Learner profile</span>
          <span className="pipeline-box">Teaching intent</span>
          <span className="pipeline-box">Quality model</span>
        </li>
        <li>{arrow}</li>
        <li>
          <span className="pipeline-box is-phase">
            <strong>Phase 1</strong> Derivation
          </span>
        </li>
        <li>{arrow}</li>
        <li className="pipeline-inputs">
          <span className={`pipeline-box${done ? ' is-done' : ''}`}>Exercise spec</span>
          <span className={`pipeline-box${done ? ' is-done' : ''}`}>Derivation trace</span>
        </li>
        <li>{arrow}</li>
        <li className="pipeline-later">
          {[2, 3, 4, 5].map((phase) => (
            <span key={phase} className="pipeline-box is-phase is-stub">
              <strong>Phase {phase}</strong>
            </span>
          ))}
          <span className="hint">Generation and checking of the exercise: not available yet.</span>
        </li>
      </ol>
    </figure>
  )
}
