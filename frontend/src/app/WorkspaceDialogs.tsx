import { useState } from 'react'
import type { MetamodelSummary, ModelHeader } from '../api/types'
import { wording } from '../domain/labels'
import { Dialog } from './Dialog'
import { type FolderNode, countModels, folderLabel } from './folders'
import { useStudio } from './store'

const MAX_FOLDER_NAME = 60

/** Where in the workspace: out of every project, or one of its folders. */
function PlaceSelect({ id, value, folders, onChange }: { id: string; value: string; folders: string[]; onChange: (path: string) => void }) {
  return (
    <select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">Nessun progetto</option>
      {folders.map((path) => (
        <option key={path} value={path}>
          {folderLabel(path)}
        </option>
      ))}
    </select>
  )
}

interface CreateModelProps {
  summaries: MetamodelSummary[]
  /** Every folder, in the order of the tree. */
  folders: string[]
  /** The folder the request comes from, '' for the top of the workspace. */
  folder: string
  onClose: () => void
}

export function CreateModelDialog({ summaries, folders, folder: initialFolder, onClose }: CreateModelProps) {
  const [nsURI, setNsURI] = useState(summaries[0]?.nsURI ?? '')
  const [name, setName] = useState('')
  const [folder, setFolder] = useState(initialFolder)
  const [role, setRole] = useState('')
  const summary = summaries.find((s) => s.nsURI === nsURI)
  const roles = summary ? wording(summary.nsURI, summary.name).roles : undefined
  const chosenRole = roles?.some((r) => r.value === role) ? role : (roles?.[0]?.value ?? '')
  const ready = !!summary && !!name.trim()
  const submit = () => {
    if (!ready) return
    void useStudio.getState().createModel(nsURI, name, chosenRole || undefined, folder || undefined)
    onClose()
  }
  return (
    <Dialog
      title="Nuovo modello"
      onClose={onClose}
      actions={
        <>
          <button type="button" onClick={onClose}>
            Annulla
          </button>
          <button type="button" className="primary" onClick={submit} disabled={!ready}>
            Crea
          </button>
        </>
      }
    >
      <div className="field">
        <label htmlFor="new-model-kind">Metamodello</label>
        <select id="new-model-kind" value={nsURI} onChange={(e) => setNsURI(e.target.value)}>
          {summaries.map((s) => (
            <option key={s.nsURI} value={s.nsURI}>
              {wording(s.nsURI, s.name).singular}
            </option>
          ))}
        </select>
      </div>
      {roles && (
        <div className="field">
          <label htmlFor="new-model-role">Tipo</label>
          <select id="new-model-role" value={chosenRole} onChange={(e) => setRole(e.target.value)}>
            {roles.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </select>
        </div>
      )}
      <div className="field">
        <label htmlFor="new-model-name">Nome</label>
        <input
          id="new-model-name"
          type="text"
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') submit()
          }}
        />
      </div>
      <div className="field">
        <label htmlFor="new-model-folder">Posizione</label>
        <PlaceSelect id="new-model-folder" value={folder} folders={folders} onChange={setFolder} />
      </div>
    </Dialog>
  )
}

interface CreateFolderProps {
  /** The folder the new one goes in; '' makes it a project. */
  parent: string
  /** Names already taken in the parent. */
  taken: string[]
  onCreated: (path: string) => void
  onClose: () => void
}

export function CreateFolderDialog({ parent, taken, onCreated, onClose }: CreateFolderProps) {
  const [name, setName] = useState('')
  const trimmed = name.trim()
  const problem = trimmed.includes('/')
    ? 'Il nome non può contenere «/».'
    : trimmed.length > MAX_FOLDER_NAME
      ? `Il nome può avere al massimo ${MAX_FOLDER_NAME} caratteri.`
      : taken.includes(trimmed)
        ? parent
          ? 'Qui c’è già una cartella con questo nome.'
          : 'C’è già un progetto con questo nome.'
        : null
  const ready = !!trimmed && !problem
  const submit = () => {
    if (!ready) return
    const path = parent ? `${parent}/${trimmed}` : trimmed
    void useStudio
      .getState()
      .createFolder(path)
      .then(() => onCreated(path))
    onClose()
  }
  return (
    <Dialog
      title={parent ? 'Nuova cartella' : 'Nuovo progetto'}
      onClose={onClose}
      actions={
        <>
          <button type="button" onClick={onClose}>
            Annulla
          </button>
          <button type="button" className="primary" onClick={submit} disabled={!ready}>
            Crea
          </button>
        </>
      }
    >
      <div className="field">
        <label htmlFor="new-folder-name">Nome</label>
        <input
          id="new-folder-name"
          type="text"
          autoFocus
          value={name}
          aria-invalid={!!problem}
          aria-describedby="new-folder-hint"
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') submit()
          }}
        />
        <p id="new-folder-hint" className="hint">
          {problem ?? (parent ? `Dentro «${folderLabel(parent)}».` : 'Un progetto raccoglie i modelli che vanno insieme; al suo interno puoi creare cartelle.')}
        </p>
      </div>
    </Dialog>
  )
}

interface MoveProps {
  /** What is moved, as the title says it: «il modello «Scala»». */
  what: string
  /** The folders it can go in, in the order of the tree; '' is the top of the workspace. */
  destinations: string[]
  /** What the top of the workspace is called for this item. */
  top: string
  onMove: (target: string) => void
  onClose: () => void
}

/** Moving without dragging: the destination is chosen among the ones that can take the item. */
export function MoveDialog({ what, destinations, top, onMove, onClose }: MoveProps) {
  const [target, setTarget] = useState(destinations[0] ?? '')
  const possible = destinations.length > 0
  return (
    <Dialog
      title={`Spostare ${what}`}
      onClose={onClose}
      actions={
        <>
          <button type="button" onClick={onClose}>
            Annulla
          </button>
          <button
            type="button"
            className="primary"
            disabled={!possible}
            onClick={() => {
              onMove(target)
              onClose()
            }}
          >
            Sposta
          </button>
        </>
      }
    >
      {possible ? (
        <div className="field">
          <label htmlFor="move-target">Destinazione</label>
          <select id="move-target" autoFocus value={target} onChange={(e) => setTarget(e.target.value)}>
            {destinations.map((path) => (
              <option key={path} value={path}>
                {path ? folderLabel(path) : top}
              </option>
            ))}
          </select>
        </div>
      ) : (
        <p>Non c’è un’altra cartella che possa accoglierlo.</p>
      )}
    </Dialog>
  )
}

export function DeleteModelDialog({ model, onClose }: { model: ModelHeader; onClose: () => void }) {
  return (
    <Dialog
      title={`Eliminare «${model.name}»?`}
      onClose={onClose}
      actions={
        <>
          <button type="button" onClick={onClose}>
            Annulla
          </button>
          <button
            type="button"
            className="danger"
            onClick={() => {
              void useStudio.getState().deleteModel(model.id)
              onClose()
            }}
          >
            Elimina
          </button>
        </>
      }
    >
      <p>Il modello viene rimosso dal workspace insieme alla disposizione del suo diagramma. I modelli che lo citano mostreranno un riferimento non trovato.</p>
    </Dialog>
  )
}

export function DeleteFolderDialog({ node, onDeleted, onClose }: { node: FolderNode; onDeleted: (path: string) => void; onClose: () => void }) {
  const count = countModels(node)
  const what = node.path.includes('/') ? 'la cartella' : 'il progetto'
  return (
    <Dialog
      title={`Eliminare ${what} «${node.name}»?`}
      onClose={onClose}
      actions={
        <>
          <button type="button" onClick={onClose}>
            Annulla
          </button>
          <button
            type="button"
            className="danger"
            onClick={() => {
              void useStudio
                .getState()
                .deleteFolder(node.path)
                .then(() => onDeleted(node.path))
              onClose()
            }}
          >
            {count > 0 ? `Elimina con ${count === 1 ? 'il modello' : `i ${count} modelli`}` : 'Elimina'}
          </button>
        </>
      }
    >
      {count > 0 ? (
        <p>
          {count === 1 ? 'Contiene un modello, che viene eliminato' : `Contiene ${count} modelli, che vengono eliminati`} dal workspace insieme
          alle cartelle al suo interno. I modelli che li citano mostreranno un riferimento non trovato.
        </p>
      ) : (
        <p>Non contiene modelli{node.children.length > 0 ? ': vengono eliminate anche le cartelle al suo interno' : ''}.</p>
      )}
    </Dialog>
  )
}
