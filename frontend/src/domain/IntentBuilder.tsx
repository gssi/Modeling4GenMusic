import { useEffect, useState } from 'react'
import type { ModelObject } from '../api/types'
import { useStudio } from '../app/store'
import { Field, NoteSelect, NumberInput, RhythmInput, Segmented, Select, TextInput } from './fields'
import { QUALITY, dimensionOf, freeDimensions, newGoal, readQualityModel } from './qualityModel'
import { INTERVAL_HINT, intervalName, maxLeap, parseIntervals } from './interval'
import { RHYTHM_HINT } from './rhythm'
import { useModelForm } from './useModelForm'
import { modelPath } from '../app/folders'

const PROFILE = 'http://music/profile'
const CONSTRAINT_LABELS: Record<string, string> = {
  ContainsPattern: 'Must contain a pattern',
  ExcludesPattern: 'Must not contain a pattern',
  RangeConstraint: 'Note range',
  RenderConstraint: 'Staff size',
  SpanConstraint: 'Hand span',
}
const LEVEL_LABELS: Record<string, string> = { LOW: 'Low', MEDIUM: 'Medium', HIGH: 'High' }
const STRENGTH_LABELS: Record<string, string> = { HARD: 'Required', SOFT: 'Preferred' }
const HAND_LABELS: Record<string, string> = { LEFT: 'Left', RIGHT: 'Right' }
const KIND_LABELS: Record<string, string> = { RHYTHM: 'Rhythmic', INTERVAL: 'Intervallic', HARMONY: 'Harmonic' }

function PatternFields({ form, owner }: { form: ReturnType<typeof useModelForm>; owner: ModelObject }) {
  const pattern = owner.contents.pattern?.[0]
  if (!pattern) {
    return (
      <button type="button" onClick={() => form.add('Pattern', { id: owner.id, feature: 'pattern' }, { kind: 'RHYTHM' })}>
        Set the pattern
      </button>
    )
  }
  const rhythmic = pattern.attributes.kind === 'RHYTHM'
  const intervals = parseIntervals(String(pattern.attributes.expression ?? ''))
  return (
    <>
      <Field label="Pattern type">
        {(id) => <Select id={id} value={pattern.attributes.kind} options={form.literals('Pattern', 'kind')} labels={KIND_LABELS} onChange={(v) => form.set(pattern.id, 'kind', v)} />}
      </Field>
      <div className="field is-wide">
        <span className="field-label">Pattern</span>
        {rhythmic ? (
          <RhythmInput label="Pattern expression" value={pattern.attributes.expression} onChange={(v) => form.set(pattern.id, 'expression', v)} />
        ) : pattern.attributes.kind === 'INTERVAL' ? (
          <>
            <TextInput label="Pattern expression" value={pattern.attributes.expression} onChange={(v) => form.set(pattern.id, 'expression', v)} />
            <p className={intervals.ok ? 'hint' : 'field-error'}>
              {intervals.ok
                ? `${INTERVAL_HINT} Widest leap: ${intervalName(maxLeap(intervals.steps))}.`
                : `Invalid pattern: ${intervals.error}.`}
            </p>
          </>
        ) : (
          <TextInput label="Pattern expression" value={pattern.attributes.expression} onChange={(v) => form.set(pattern.id, 'expression', v)} />
        )}
      </div>
    </>
  )
}

/** The teaching intent as a form: what the exercise is about, its constraints and its quality goals. */
export function IntentBuilder({ modelId }: { modelId: string }) {
  const form = useModelForm(modelId)
  const models = useStudio((s) => s.models)
  const externals = useStudio((s) => s.externals)
  const loadExternals = useStudio((s) => s.loadExternals)
  const [newConstraint, setNewConstraint] = useState('')
  const spec = form.root

  useEffect(() => {
    void loadExternals(modelId)
  }, [loadExternals, modelId, models])

  if (!spec || spec.eClass !== 'ExerciseSpec') {
    return (
      <div className="form-view">
        <p>This exercise is still empty.</p>
        <button type="button" className="primary" onClick={() => form.add('ExerciseSpec', null, { meter: '4/4', bars: 8 })}>
          Start the intent
        </button>
      </div>
    )
  }

  const a = spec.attributes
  const learners = models
    .filter((m) => m.metamodel === PROFILE)
    .flatMap((m) => (externals[m.id]?.roots ?? []).filter((r) => r.eClass === 'Learner').map((r) => ({ key: `${m.id}#${r.id}`, model: m.id, id: r.id, label: `${r.attributes.name ?? r.id} (${m.name})` })))
  const learnerRef = spec.references.learner?.[0]
  const learnerKey = learnerRef ? `${learnerRef.model}#${learnerRef.id}` : ''
  const constraints = spec.contents.constraints ?? []
  const goals = spec.contents.qualityGoals ?? []
  const constraintTypes = form.subclasses('Constraint')
  const qualityModels = models.filter((m) => m.metamodel === QUALITY)
  const qualityRef = spec.references.qualityModel?.[0]
  const qualityDoc = qualityRef?.model ? externals[qualityRef.model] : undefined
  const quality = qualityDoc ? readQualityModel(qualityDoc) : null
  const free = freeDimensions(goals, quality)
  const chooseQuality = (model: string) => {
    const root = externals[model]?.roots.find((r) => r.eClass === 'QualityModel')
    form.setRef(spec.id, 'qualityModel', root ? { model, id: root.id } : null)
  }

  const addConstraint = (className: string) => {
    const parent = { id: spec.id, feature: 'constraints' }
    if (className === 'ContainsPattern' || className === 'ExcludesPattern') {
      form.add(className, parent, {}, [{ feature: 'pattern', className: 'Pattern', attributes: { kind: 'RHYTHM' } }])
    } else if (className === 'RangeConstraint') {
      form.add(className, parent, { lowestMidi: 60, highestMidi: 72 })
    } else if (className === 'SpanConstraint') {
      form.add(className, parent, { hand: 'RIGHT', maxSimultaneousSemitones: 12, maxStretchInPosition: 12 })
    } else if (className === 'RenderConstraint') {
      form.add(className, parent, { staffScale: 1 })
    } else {
      form.add(className, parent)
    }
  }

  return (
    <div className="form-view">
      <section>
        <h2>Exercise</h2>
        <div className="form-grid">
          <Field label="Learner" hint={learners.length ? undefined : 'Create a profile first: the intent is written for a learner.'}>
            {(id) => (
              <select
                id={id}
                value={learnerKey}
                onChange={(e) => {
                  const chosen = learners.find((l) => l.key === e.target.value)
                  form.setRef(spec.id, 'learner', chosen ? { model: chosen.model, id: chosen.id } : null)
                }}
              >
                <option value="">None</option>
                {learnerRef && !learners.some((l) => l.key === learnerKey) && <option value={learnerKey}>{learnerRef.id}</option>}
                {learners.map((l) => (
                  <option key={l.key} value={l.key}>
                    {l.label}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label="Key" hint="As in ABC: G, Dm, Bb…">
            {(id) => <TextInput id={id} value={a.key} onChange={(v) => form.set(spec.id, 'key', v)} />}
          </Field>
          <Field label="Meter">{(id) => <TextInput id={id} value={a.meter} onChange={(v) => form.set(spec.id, 'meter', v)} />}</Field>
          <Field label="Bars">{(id) => <NumberInput id={id} integer value={a.bars} onChange={(v) => form.set(spec.id, 'bars', v ?? 0)} />}</Field>
          <Field label="Requested tempo (bpm)">
            {(id) => <NumberInput id={id} integer value={a.requestedBpm} onChange={(v) => form.set(spec.id, 'requestedBpm', v ?? 0)} />}
          </Field>
        </div>
      </section>

      <section>
        <h2>Constraints</h2>
        <p className="hint">{RHYTHM_HINT}</p>
        {constraints.length === 0 && <p className="hint">No constraints. Add one to say what the exercise must or must not contain.</p>}
        {constraints.map((constraint) => (
          <div key={constraint.id} className="form-card">
            <div className="form-row-head">
              <h3>{CONSTRAINT_LABELS[constraint.eClass] ?? constraint.eClass}</h3>
              <button type="button" className="icon" aria-label={`Delete the constraint ${constraint.id}`} onClick={() => form.remove(constraint.id)}>
                ×
              </button>
            </div>
            <div className="form-grid">
              {(constraint.eClass === 'ContainsPattern' || constraint.eClass === 'ExcludesPattern') && <PatternFields form={form} owner={constraint} />}
              {constraint.eClass === 'ContainsPattern' && (
                <Field label="At least how many times">
                  {(id) => <NumberInput id={id} integer value={constraint.attributes.minOccurrences} onChange={(v) => form.set(constraint.id, 'minOccurrences', v ?? 1)} />}
                </Field>
              )}
              {constraint.eClass === 'RangeConstraint' && (
                <>
                  <Field label="Lowest note">{(id) => <NoteSelect id={id} value={constraint.attributes.lowestMidi} onChange={(v) => form.set(constraint.id, 'lowestMidi', v)} />}</Field>
                  <Field label="Highest note">{(id) => <NoteSelect id={id} value={constraint.attributes.highestMidi} onChange={(v) => form.set(constraint.id, 'highestMidi', v)} />}</Field>
                </>
              )}
              {constraint.eClass === 'SpanConstraint' && (
                <>
                  <Field label="Hand">
                    {(id) => <Select id={id} value={constraint.attributes.hand} options={form.literals('SpanConstraint', 'hand')} labels={HAND_LABELS} onChange={(v) => form.set(constraint.id, 'hand', v)} />}
                  </Field>
                  <Field label="Widest interval between simultaneous notes (semitones)">
                    {(id) => <NumberInput id={id} integer value={constraint.attributes.maxSimultaneousSemitones} onChange={(v) => form.set(constraint.id, 'maxSimultaneousSemitones', v ?? 0)} />}
                  </Field>
                  <Field label="Widest leap without moving the hand (semitones)">
                    {(id) => <NumberInput id={id} integer value={constraint.attributes.maxStretchInPosition} onChange={(v) => form.set(constraint.id, 'maxStretchInPosition', v ?? 0)} />}
                  </Field>
                </>
              )}
              {constraint.eClass === 'RenderConstraint' && (
                <Field label="Staff magnification">
                  {(id) => <NumberInput id={id} value={constraint.attributes.staffScale} onChange={(v) => form.set(constraint.id, 'staffScale', v ?? 1)} />}
                </Field>
              )}
              <div className="field">
                <span className="field-label">Strength</span>
                <Segmented
                  legend={`Strength of the constraint ${constraint.id}`}
                  value={constraint.attributes.strength}
                  options={form.literals(constraint.eClass, 'strength')}
                  labels={STRENGTH_LABELS}
                  onChange={(v) => form.set(constraint.id, 'strength', v)}
                />
              </div>
            </div>
          </div>
        ))}
        <div className="form-add">
          <select aria-label="Constraint type to add" value={newConstraint} onChange={(e) => setNewConstraint(e.target.value)}>
            <option value="">Choose the constraint type…</option>
            {constraintTypes.map((type) => (
              <option key={type} value={type}>
                {CONSTRAINT_LABELS[type] ?? type}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={!newConstraint}
            onClick={() => {
              addConstraint(newConstraint)
              setNewConstraint('')
            }}
          >
            Add constraint
          </button>
        </div>
      </section>

      <section>
        <h2>Quality goals</h2>
        <p className="hint">How demanding the exercise must be. The available dimensions are those of the chosen quality model.</p>
        <Field label="Quality model" hint={qualityModels.length ? undefined : 'No quality model in the workspace: create or import one to set goals.'}>
          {(id) => (
            <select id={id} value={qualityRef?.model ?? ''} onChange={(e) => chooseQuality(e.target.value)}>
              <option value="">None</option>
              {qualityRef?.model && !qualityModels.some((m) => m.id === qualityRef.model) && <option value={qualityRef.model}>{qualityRef.model}</option>}
              {qualityModels.map((m) => (
                <option key={m.id} value={m.id}>
                  {modelPath(m)}
                </option>
              ))}
            </select>
          )}
        </Field>
        {quality && goals.length === 0 && <p className="hint">No goals. For the dimensions you do not set, what the quality model says applies.</p>}
        {goals.map((goal) => {
          const dimension = dimensionOf(goal, quality)
          const title = dimension?.label ?? goal.references.dimension?.[0]?.id ?? goal.id
          const choices = dimension ? [dimension, ...free] : free
          return (
            <div key={goal.id} className="form-goal">
              <select
                aria-label={`Dimension of the goal ${goal.id}`}
                value={dimension?.id ?? ''}
                onChange={(e) => quality && form.setRef(goal.id, 'dimension', { model: quality.model, id: e.target.value })}
              >
                {!dimension && <option value="">{title} (not in the quality model)</option>}
                {choices.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.label}
                  </option>
                ))}
              </select>
              <Segmented legend={`Level of ${title}`} value={goal.attributes.level ?? 'LOW'} options={form.literals('QualityGoal', 'level')} labels={LEVEL_LABELS} onChange={(v) => form.set(goal.id, 'level', v)} />
              <button type="button" className="icon" aria-label={`Delete the goal ${title}`} onClick={() => form.remove(goal.id)}>
                ×
              </button>
              {dimension?.description && <p className="hint form-goal-note">{dimension.description}</p>}
            </div>
          )
        })}
        <button
          type="button"
          disabled={!quality || free.length === 0}
          onClick={() => quality && free[0] && form.insert({ id: spec.id, feature: 'qualityGoals' }, newGoal(form.newId('QualityGoal'), quality, free[0], 'MEDIUM'))}
        >
          Add quality goal
        </button>
      </section>
    </div>
  )
}
