import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { useStudio } from '../app/store'
import { downloadText } from './download'
import { allObjects } from './modelOps'
import { fromYaml, toYaml, toYamlFile } from './yamlSyntax'

interface TextViewProps {
  modelId: string
  /** Application commands shown after the save and validate buttons. */
  toolbarExtra?: ReactNode
}

/**
 * The model as YAML text. The text is read while it is written: when it can be read, the model follows
 * it; while it cannot, the model stays as it was and is not saved.
 */
export function TextView({ modelId, toolbarExtra }: TextViewProps) {
  const model = useStudio((s) => s.open[modelId])
  const metamodels = useStudio((s) => s.metamodels)
  const { mutate, save, validate, undo, redo, renamePosition, setTextInvalid } = useStudio.getState()
  const { roots, metamodel: nsURI } = model.doc
  const selected = model.selection[0]

  const [text, setText] = useState(() => toYaml(roots, metamodels, nsURI))
  /** The objects the text stands for: any other content of the model was made elsewhere. */
  const shown = useRef(roots)
  const area = useRef<HTMLTextAreaElement>(null)

  const read = useMemo(() => fromYaml(text, metamodels, nsURI, roots), [text, metamodels, nsURI, roots])
  const problems = read.ok ? [] : read.problems
  /** Line where each element starts, as of the last text that could be read. */
  const lines = useRef<Record<string, number>>({})
  useEffect(() => {
    if (read.ok) lines.current = read.lines
  }, [read])

  // The model changed elsewhere (undo, a quick fix, a restored version): the text is written again.
  useEffect(() => {
    if (roots === shown.current) return
    shown.current = roots
    setText(toYaml(roots, metamodels, nsURI))
    setTextInvalid(modelId, false)
  }, [roots, metamodels, nsURI, modelId, setTextInvalid])

  // Leaving the view drops a text that could not be read.
  useEffect(() => () => setTextInvalid(modelId, false), [modelId, setTextInvalid])

  const goToLine = (line: number) => {
    const element = area.current
    if (!element) return
    const all = element.value.split('\n')
    const start = all.slice(0, Math.max(0, line - 1)).reduce((n, l) => n + l.length + 1, 0)
    element.focus()
    element.setSelectionRange(start, start + (all[line - 1]?.length ?? 0))
    const lineHeight = parseFloat(getComputedStyle(element).lineHeight) || 20
    const top = (line - 1) * lineHeight
    if (top < element.scrollTop || top > element.scrollTop + element.clientHeight - 2 * lineHeight) {
      element.scrollTop = Math.max(0, top - element.clientHeight / 3)
    }
  }

  // An element chosen elsewhere, as from the list of problems, is shown in the text.
  useEffect(() => {
    const line = selected ? lines.current[selected] : undefined
    if (line) goToLine(line)
  }, [selected])

  const change = (next: string, caret: number) => {
    setText(next)
    const current = useStudio.getState().open[modelId]?.doc.roots ?? []
    const result = fromYaml(next, metamodels, nsURI, current)
    setTextInvalid(modelId, !result.ok)
    if (!result.ok || toYaml(result.roots, metamodels, nsURI) === toYaml(current, metamodels, nsURI)) return

    // One id gone and one new, on the same class: the element was renamed, and keeps its place in the diagram.
    const before = new Map(allObjects(current).map((o) => [o.id, o.eClass]))
    const after = new Map(allObjects(result.roots).map((o) => [o.id, o.eClass]))
    const gone = [...before.keys()].filter((id) => !after.has(id))
    const added = [...after.keys()].filter((id) => !before.has(id))
    if (gone.length === 1 && added.length === 1 && before.get(gone[0]) === after.get(added[0])) {
      renamePosition(modelId, gone[0], added[0])
    }

    shown.current = result.roots
    // What is typed on one line is one step to undo; another line starts another step.
    const line = next.slice(0, caret).split('\n').length
    mutate(modelId, () => result.roots, `yaml:${line}`)
  }

  const invalid = problems.length > 0
  const checkId = `text-check-${modelId}`
  const sourceId = `text-source-${modelId}`

  return (
    <div className="canvas">
      <div className="canvas-toolbar" role="toolbar" aria-label="Model actions">
        <button type="button" className="primary" onClick={() => void save(modelId)} disabled={!model.dirty || invalid}>
          Save
        </button>
        <button
          type="button"
          onClick={() => void validate(modelId)}
          disabled={model.dirty || invalid}
          title={model.dirty || invalid ? 'Save to validate' : undefined}
        >
          Validate
        </button>
        {toolbarExtra}
        <span className="toolbar-gap" />
        <button type="button" onClick={() => undo(modelId)} disabled={!model.past.length}>
          Undo
        </button>
        <button type="button" onClick={() => redo(modelId)} disabled={!model.future.length}>
          Redo
        </button>
        <span className="toolbar-gap" />
        <button
          type="button"
          onClick={() => downloadText(toYamlFile(model.doc, metamodels), `${modelId}.yaml`, 'application/yaml')}
          disabled={invalid}
          title={invalid ? 'Fix the errors to export' : undefined}
        >
          Export YAML
        </button>
      </div>
      <div className="text-view">
        <label htmlFor={sourceId} className="visually-hidden">
          YAML text of {model.doc.name}
        </label>
        <textarea
          id={sourceId}
          ref={area}
          className="rule-source"
          value={text}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          aria-describedby={checkId}
          aria-invalid={invalid}
          onChange={(e) => change(e.target.value, e.target.selectionStart)}
        />
        <div id={checkId} className="rule-check" aria-live="polite">
          {invalid ? (
            <div className="rule-problems">
              <p>
                {problems.length === 1
                  ? 'There is an error in the text: until you fix it'
                  : `There are ${problems.length} errors in the text: until you fix them`}{' '}
                the model stays as it was.
              </p>
              <ul>
                {problems.map((p, i) => (
                  <li key={i}>
                    <button type="button" className="link" onClick={() => goToLine(p.line)}>
                      line {p.line}, column {p.column}
                    </button>
                    : {p.reason}
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="hint">The text is correct: the model follows it as you type.</p>
          )}
        </div>
      </div>
    </div>
  )
}
