import { useEffect, useMemo, useState } from 'react'
import { Dialog } from './app/Dialog'
import { ProblemsPanel } from './app/ProblemsPanel'
import { VersionsButton } from './app/VersionHistory'
import { RulesView } from './app/RulesView'
import { DERIVE_TAB, RULES_TAB, useStudio } from './app/store'
import { metamodelColor } from './app/theme'
import { ancestors, folderLabel, modelPath } from './app/folders'
import { WorkspacePanel } from './app/WorkspacePanel'
import { roleOptions } from './domain/labels'
import { DerivationView } from './domain/DerivationView'
import { provenanceDecoration } from './domain/provenance'
import { DerivationLog, ProvenanceSection } from './domain/ProvenanceSection'
import { domainView } from './domain/views'
import { Canvas } from './editor/Canvas'
import { Palette } from './editor/Palette'
import { PropertiesPanel } from './editor/PropertiesPanel'
import { TextView } from './editor/TextView'

/** Where the model is in the workspace; a level shows that folder in the panel on the left. */
function ModelPath({ folder }: { folder: string }) {
  const levels = ancestors(folder)
  return (
    <nav className="pane-path" aria-label="Location in the workspace">
      {levels.length === 0 && <span>Outside projects</span>}
      {levels.map((path, i) => (
        <span key={path}>
          {i > 0 && <span aria-hidden="true"> / </span>}
          <button type="button" className="link" title="Show in the workspace" onClick={() => useStudio.getState().revealFolder(path)}>
            {path.split('/').at(-1)}
          </button>
        </span>
      ))}
    </nav>
  )
}

/** One model in the centre: the switch between diagram and form, and the chosen view. */
function ModelPane({ modelId, beside }: { modelId: string; beside?: boolean }) {
  const model = useStudio((s) => s.open[modelId])
  const mode = useStudio((s) => s.viewMode[modelId] ?? 'diagram')
  const provenance = useStudio((s) => s.provenance[modelId])
  const { setViewMode, setRole, save, undo, redo, closeSplit } = useStudio.getState()
  const decoration = useMemo(() => (provenance ? provenanceDecoration(provenance) : undefined), [provenance])
  const view = domainView(model.doc.metamodel, model.doc.role)
  const roles = roleOptions(model.doc.metamodel)
  const Form = view?.component

  return (
    <section className="pane" aria-label={model.doc.name}>
      <div className="pane-head">
        {beside && <h2>{model.doc.name}</h2>}
        <div className="segmented" role="group" aria-label="Model view">
          <button type="button" className={mode === 'diagram' ? 'is-on' : undefined} aria-pressed={mode === 'diagram'} onClick={() => setViewMode(modelId, 'diagram')}>
            Diagram
          </button>
          {view && (
            <button type="button" className={mode === 'form' ? 'is-on' : undefined} aria-pressed={mode === 'form'} onClick={() => setViewMode(modelId, 'form')}>
              {view.label}
            </button>
          )}
          <button type="button" className={mode === 'text' ? 'is-on' : undefined} aria-pressed={mode === 'text'} onClick={() => setViewMode(modelId, 'text')}>
            YAML
          </button>
        </div>
        {roles.length > 0 && (
          <label className="pane-role">
            Type
            <select aria-label="Model type" value={model.doc.role ?? ''} onChange={(e) => setRole(modelId, e.target.value)}>
              {!model.doc.role && <option value="">Not set</option>}
              {roles.map((role) => (
                <option key={role.value} value={role.value}>
                  {role.label}
                </option>
              ))}
            </select>
          </label>
        )}
        <ModelPath folder={model.doc.folder ?? ''} />
        {beside && (
          <button type="button" onClick={closeSplit}>
            Close comparison
          </button>
        )}
      </div>
      {Form && mode === 'form' ? (
        <div className="canvas">
          <div className="canvas-toolbar" role="toolbar" aria-label="Model actions">
            <button type="button" className="primary" onClick={() => void save(modelId)} disabled={!model.dirty}>
              Save
            </button>
            <VersionsButton modelId={modelId} />
            <span className="toolbar-gap" />
            <button type="button" onClick={() => undo(modelId)} disabled={!model.past.length}>
              Undo
            </button>
            <button type="button" onClick={() => redo(modelId)} disabled={!model.future.length}>
              Redo
            </button>
          </div>
          <div className="form-scroll">
            <Form modelId={modelId} />
          </div>
        </div>
      ) : mode === 'text' ? (
        <TextView key={modelId} modelId={modelId} toolbarExtra={<VersionsButton modelId={modelId} />} />
      ) : (
        <Canvas key={modelId} modelId={modelId} decoration={decoration} toolbarExtra={<VersionsButton modelId={modelId} />} />
      )}
    </section>
  )
}

function BottomPanel({ modelId }: { modelId: string | null }) {
  const provenance = useStudio((s) => (modelId ? s.provenance[modelId] : undefined))
  const [tab, setTab] = useState<'problems' | 'log'>('problems')
  const showLog = tab === 'log' && !!provenance && !!modelId
  return (
    <>
      {provenance && (
        <div className="bottom-tabs" role="group" aria-label="Bottom panel">
          <button type="button" className={!showLog ? 'is-on' : undefined} aria-pressed={!showLog} onClick={() => setTab('problems')}>
            Problems
          </button>
          <button type="button" className={showLog ? 'is-on' : undefined} aria-pressed={showLog} onClick={() => setTab('log')}>
            Derivation log
          </button>
        </div>
      )}
      {showLog ? (
        <section className="problems" aria-label="Derivation log">
          <DerivationLog provenance={provenance} onSelect={(id) => useStudio.getState().select(modelId, [id])} />
        </section>
      ) : (
        <ProblemsPanel modelId={modelId} />
      )}
    </>
  )
}

export default function App() {
  const ready = useStudio((s) => s.ready)
  const loadError = useStudio((s) => s.loadError)
  const tabs = useStudio((s) => s.tabs)
  const activeId = useStudio((s) => s.activeId)
  const open = useStudio((s) => s.open)
  const split = useStudio((s) => s.split)
  const viewMode = useStudio((s) => s.viewMode)
  const provenance = useStudio((s) => s.provenance)
  const metamodels = useStudio((s) => s.metamodels)
  const summaries = useStudio((s) => s.summaries)
  const notice = useStudio((s) => s.notice)
  const pending = useStudio((s) => s.pendingPlacement)
  const { init, activate, closeTab, notify, requestAdd, placePending, save, openDerivation, openRules } = useStudio.getState()

  useEffect(() => {
    void init()
  }, [init])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
        event.preventDefault()
        const id = useStudio.getState().activeId
        if (id && useStudio.getState().open[id]) void save(id)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [save])

  useEffect(() => {
    if (notice?.kind !== 'info') return
    const timer = setTimeout(() => notify(null), 4000)
    return () => clearTimeout(timer)
  }, [notice, notify])

  // Warn before leaving with unsaved changes.
  useEffect(() => {
    const dirty = Object.values(open).some((m) => m.dirty)
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [open])

  if (loadError) {
    return (
      <main className="startup">
        <h1>Music Learner Modeling Studio</h1>
        <p>Could not read the metamodels from the server: {loadError}</p>
        <button type="button" onClick={() => void init()}>
          Retry
        </button>
      </main>
    )
  }
  if (!ready) {
    return (
      <main className="startup">
        <h1>Music Learner Modeling Studio</h1>
        <p>Loading the metamodels…</p>
      </main>
    )
  }

  const active = activeId ? open[activeId] : undefined
  const activeMetamodel = active ? metamodels[active.doc.metamodel] : undefined
  const activeMode = active ? (viewMode[active.doc.id] ?? 'diagram') : 'diagram'
  const diagram = !!active && activeMode === 'diagram'
  const beside = split && split !== activeId && open[split] ? split : null
  const activeProvenance = active ? provenance[active.doc.id] : undefined
  // Two open models with one name are told apart by their folder.
  const sameName = (id: string) => tabs.some((other) => other !== id && open[other]?.doc.name === open[id]?.doc.name)
  const tabName = (id: string) => (id === DERIVE_TAB ? 'Derivation' : id === RULES_TAB ? 'Rules' : (open[id]?.doc.name ?? id))

  return (
    <div className="shell">
      <header className="shell-header">
        <h1>Music Learner Modeling Studio</h1>
        <button type="button" className="header-action" onClick={openDerivation}>
          Derive an exercise
        </button>
        <button type="button" className="header-action" onClick={() => openRules()}>
          Rules
        </button>
        <div className={`notice${notice ? ` is-${notice.kind}` : ''}`} role="status" aria-live="polite">
          {notice && (
            <>
              <span>{notice.text}</span>
              <button type="button" className="icon" aria-label="Dismiss message" onClick={() => notify(null)}>
                ×
              </button>
            </>
          )}
        </div>
      </header>

      <div className="shell-left">
        <WorkspacePanel />
        {active && activeMetamodel && diagram && (
          <Palette
            metamodel={activeMetamodel}
            color={metamodelColor(summaries, activeMetamodel.nsURI)}
            onAdd={(className) => requestAdd(active.doc.id, className)}
          />
        )}
      </div>

      <main className="shell-center">
        {tabs.length > 0 && (
          <div className="tabs" role="tablist" aria-label="Open tabs">
            {tabs.map((id) => (
              <div key={id} className={`tab${id === activeId ? ' is-active' : ''}`}>
                <button type="button" role="tab" aria-selected={id === activeId} title={open[id] ? modelPath(open[id].doc) : undefined} onClick={() => activate(id)}>
                  {tabName(id)}
                  {open[id]?.doc.folder && sameName(id) && <span className="tab-folder"> {folderLabel(open[id].doc.folder)}</span>}
                  {open[id]?.dirty && (
                    <span title="Unsaved changes">
                      {' '}
                      •<span className="visually-hidden"> (unsaved changes)</span>
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  className="icon"
                  aria-label={`Close ${tabName(id)}`}
                  onClick={() => {
                    if (open[id]?.dirty) {
                      notify({ kind: 'error', text: 'Save your changes before closing the tab, or undo them.' })
                    } else {
                      closeTab(id)
                    }
                  }}
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        )}
        {activeId === DERIVE_TAB ? (
          <div className="form-scroll">
            <DerivationView />
          </div>
        ) : activeId === RULES_TAB ? (
          <div className="form-scroll">
            <RulesView />
          </div>
        ) : active ? (
          <div className={`panes${beside ? ' is-split' : ''}`}>
            <ModelPane key={active.doc.id} modelId={active.doc.id} />
            {beside && <ModelPane key={beside} modelId={beside} beside />}
          </div>
        ) : (
          <div className="welcome">
            <h2>Open a model or create one</h2>
            <p>
              The workspace is on the left: the projects, with their folders and models. “New model” creates one,
              “Import” loads one from an XMI or YAML file; the other actions are in the “⋯” menu of each row. Once you have a
              profile, an intent and a quality model, “Derive an exercise” produces the complete specification.
            </p>
          </div>
        )}
      </main>

      <div className="shell-right">
        {active && diagram && (
          <PropertiesPanel
            modelId={active.doc.id}
            extra={activeProvenance ? (elementId) => <ProvenanceSection links={activeProvenance.byElement[elementId] ?? []} /> : undefined}
          />
        )}
        {active && !diagram && (
          <aside className="properties" aria-label="Properties">
            <h2>Properties</h2>
            {activeMode === 'text' ? (
              <>
                <p className="hint">
                  In the text every element is a map: “class”, “id”, then its attributes, the elements it contains and its references.
                </p>
                <p className="hint">
                  A reference is the id of the element, or “model#id” if it is in another model. “class” can be omitted where only one
                  class fits; a missing “id” is assigned.
                </p>
                <p className="hint">Switch to “Diagram” to see every element with its properties.</p>
              </>
            ) : (
              <p className="hint">In the form you edit the values directly. Switch to “Diagram” to see every element with its properties.</p>
            )}
          </aside>
        )}
      </div>

      <div className="shell-bottom">
        <BottomPanel modelId={active?.doc.id ?? null} />
      </div>

      {pending && (
        <Dialog title={`Where does the new ${pending.className} go?`} onClose={() => placePending(null)}>
          <p>More than one element of the model can contain it. Choose the container.</p>
          <ul className="choice-list">
            {pending.slots.map((slot) => (
              <li key={`${slot.parent.id}.${slot.reference.name}`}>
                <button type="button" onClick={() => placePending(slot)}>
                  {slot.parent.id} : {slot.parent.eClass}
                  <span className="choice-detail"> as {slot.reference.name}</span>
                </button>
              </li>
            ))}
          </ul>
        </Dialog>
      )}
    </div>
  )
}
