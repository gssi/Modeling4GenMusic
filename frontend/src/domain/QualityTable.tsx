import { useEffect, useState } from 'react'
import { api } from '../api/client'
import type { MetricInfo } from '../api/types'
import { Field, NumberInput, Select, TextInput } from './fields'
import { bandIssues } from './quality'
import { newDimensionName } from './qualityModel'
import { useModelForm } from './useModelForm'

const INSTRUMENT_LABELS: Record<string, string> = { PIANO: 'Piano', GUITAR: 'Guitar', FLUTE: 'Flute' }
const LEVEL_LABELS: Record<string, string> = { LOW: 'Low', MEDIUM: 'Medium', HIGH: 'High' }
const AREA_LABELS: Record<string, string> = { RHYTHM: 'Rhythm', PITCH_READING: 'Note reading', TECHNIQUE: 'Technique' }

/**
 * The quality model as a form: its dimensions, each with the metric that measures it and what
 * every level means. Dimensions are added here; the metrics are the ones the server can compute.
 */
export function QualityTable({ modelId }: { modelId: string }) {
  const form = useModelForm(modelId)
  const model = form.root
  const [metrics, setMetrics] = useState<MetricInfo[]>([])

  useEffect(() => {
    api.listMetrics().then(setMetrics, () => setMetrics([]))
  }, [])

  if (!model || model.eClass !== 'QualityModel') {
    return (
      <div className="form-view">
        <p>This quality model is empty.</p>
        <button type="button" className="primary" onClick={() => form.add('QualityModel', null)}>
          Create the quality model
        </button>
      </div>
    )
  }

  const dimensions = model.contents.dimensions ?? []
  const levels = form.literals('Band', 'level')
  const areas = form.literals('QualityDimension', 'skillArea')

  return (
    <div className="form-view">
      <section>
        <h2>Quality model</h2>
        <p className="hint">
          The dimensions along which an exercise can be asked to be simple or demanding. Every intent that uses this model can set a level for each
          one.
        </p>
        <div className="form-grid">
          <Field label="Instrument">
            {(id) => (
              <Select id={id} value={model.attributes.instrument} options={form.literals('QualityModel', 'instrument')} labels={INSTRUMENT_LABELS} onChange={(v) => form.set(model.id, 'instrument', v)} />
            )}
          </Field>
        </div>
      </section>

      {dimensions.length === 0 && <p className="hint">No dimensions. Add one to be able to set quality goals in the intents.</p>}
      {dimensions.map((dimension) => {
        const a = dimension.attributes
        const bands = dimension.contents.bands ?? []
        const issues = bandIssues(bands.map((b) => ({ level: LEVEL_LABELS[String(b.attributes.level)] ?? String(b.attributes.level), min: Number(b.attributes.min ?? 0), max: Number(b.attributes.max ?? 0) })))
        const title = String(a.label ?? a.name ?? dimension.id)
        const metric = String(a.metric ?? '')
        const known = metrics.find((m) => m.name === metric)
        const names = metrics.some((m) => m.name === metric) || !metric ? metrics.map((m) => m.name) : [metric, ...metrics.map((m) => m.name)]
        return (
          <section key={dimension.id}>
            <div className="form-row-head">
              <h2>{title}</h2>
              <button type="button" onClick={() => form.remove(dimension.id)}>
                Delete {title}
              </button>
            </div>
            <div className="form-grid">
              <Field label="Name" hint="No spaces: it is the name the dimension has in the models.">
                {(id) => <TextInput id={id} label={`Name of ${title}`} value={a.name} onChange={(v) => form.set(dimension.id, 'name', v)} />}
              </Field>
              <Field label="Label">{(id) => <TextInput id={id} label={`Label of ${title}`} value={a.label} onChange={(v) => form.set(dimension.id, 'label', v)} />}</Field>
              <Field label="Metric" hint={known?.description ?? (metric ? 'This metric is not among those the studio can compute.' : undefined)}>
                {(id) => (
                  <select id={id} aria-label={`Metric of ${title}`} value={metric} onChange={(e) => form.set(dimension.id, 'metric', e.target.value)}>
                    {!metric && <option value="">Choose…</option>}
                    {names.map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
              <div className="field is-wide">
                <label htmlFor={`${dimension.id}-description`}>Description</label>
                <input
                  id={`${dimension.id}-description`}
                  type="text"
                  value={a.description === undefined ? '' : String(a.description)}
                  onChange={(e) => form.set(dimension.id, 'description', e.target.value === '' ? undefined : e.target.value)}
                />
              </div>
            </div>
            <div className="form-check">
              <input id={`${dimension.id}-implicit`} type="checkbox" checked={a.implicit === true} onChange={(e) => form.set(dimension.id, 'implicit', e.target.checked)} />
              <label htmlFor={`${dimension.id}-implicit`}>Applies even when the intent does not mention it, at level</label>
              <Select label={`Default level of ${title}`} value={a.defaultLevel ?? levels[0]} options={levels} labels={LEVEL_LABELS} onChange={(v) => form.set(dimension.id, 'defaultLevel', v)} />
            </div>
            <div className="form-check">
              <input id={`${dimension.id}-skill`} type="checkbox" checked={a.skillLimited === true} onChange={(e) => form.set(dimension.id, 'skillLimited', e.target.checked)} />
              <label htmlFor={`${dimension.id}-skill`}>Warn if it is asked high of a learner who is weak in</label>
              <Select label={`Skill linked to ${title}`} value={a.skillArea ?? areas[0]} options={areas} labels={AREA_LABELS} onChange={(v) => form.set(dimension.id, 'skillArea', v)} />
            </div>
            <table className="form-table">
              <thead>
                <tr>
                  <th scope="col">Level</th>
                  <th scope="col">From</th>
                  <th scope="col">To</th>
                  <th scope="col">Phrase for the generator (in English)</th>
                </tr>
              </thead>
              <tbody>
                {levels.map((level) => {
                  const band = bands.find((b) => (b.attributes.level ?? levels[0]) === level)
                  const name = LEVEL_LABELS[level] ?? level
                  return (
                    <tr key={level}>
                      <th scope="row">{name}</th>
                      {band ? (
                        <>
                          <td>
                            <NumberInput label={`${title}, ${name}: from`} value={band.attributes.min ?? 0} onChange={(v) => form.set(band.id, 'min', v ?? 0)} />
                          </td>
                          <td>
                            <NumberInput label={`${title}, ${name}: to`} value={band.attributes.max ?? 0} onChange={(v) => form.set(band.id, 'max', v ?? 0)} />
                          </td>
                          <td className="is-wide">
                            <TextInput label={`${title}, ${name}: phrase for the generator`} value={band.attributes.hint} onChange={(v) => form.set(band.id, 'hint', v)} />
                          </td>
                        </>
                      ) : (
                        <td colSpan={3}>
                          <button type="button" onClick={() => form.add('Band', { id: dimension.id, feature: 'bands' }, { level, min: 0, max: 1 })}>
                            Add the {name.toLowerCase()} band
                          </button>
                        </td>
                      )}
                    </tr>
                  )
                })}
              </tbody>
            </table>
            {issues.length > 0 && (
              <ul className="form-warnings" role="status">
                {issues.map((issue) => (
                  <li key={issue}>{issue}</li>
                ))}
              </ul>
            )}
          </section>
        )
      })}

      <button
        type="button"
        onClick={() =>
          form.add(
            'QualityDimension',
            { id: model.id, feature: 'dimensions' },
            { name: newDimensionName(dimensions.map((d) => String(d.attributes.name ?? ''))), metric: metrics[0]?.name ?? '' },
            levels.map((level, i) => ({
              feature: 'bands',
              className: 'Band',
              attributes: { level, min: Math.round((i / levels.length) * 100) / 100, max: Math.round(((i + 1) / levels.length) * 100) / 100 },
            })),
          )
        }
      >
        Add quality dimension
      </button>
    </div>
  )
}
