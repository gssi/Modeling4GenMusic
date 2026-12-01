import { type CSSProperties, type DragEvent, type MouseEvent, useEffect, useRef, useState } from 'react'
import type { MetamodelSummary, ModelHeader } from '../api/types'
import { kindTag } from '../domain/labels'
import { type FolderNode, countModels, folderDepth } from './folders'
import { metamodelColor } from './theme'

/** What a row of the tree stands for, when something is asked about it. */
export type TreeItem = { kind: 'folder'; node: FolderNode } | { kind: 'model'; model: ModelHeader }

interface TreeProps {
  summaries: MetamodelSummary[]
  activeId: string | null
  /** Models with changes not saved yet. */
  dirty: (id: string) => boolean
  isOpen: (path: string) => boolean
  onToggle: (path: string) => void
  onOpenModel: (id: string) => void
  /** The actions on a row are asked for; they open at the given point of the window. */
  onMenu: (item: TreeItem, x: number, y: number) => void
  /** The row whose name is being typed again: the id of a model or the path of a folder. */
  renaming: string | null
  /** The new name, or null when the person gave up. */
  onRename: (item: TreeItem, name: string | null) => void
  /** The folder what is dragged would go in if released now. */
  dropTarget: string | null
  onDragStart: (item: TreeItem) => void
  onDragEnd: () => void
  /** Drag events of a place where things are dropped into the folder `path`. */
  dropZone: (path: string) => { onDragOver: (e: DragEvent) => void; onDrop: (e: DragEvent) => void }
}

const indent = (depth: number) => ({ '--depth': depth }) as CSSProperties

function FolderIcon({ project }: { project: boolean }) {
  return (
    <svg className="tree-icon" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
      <path
        d="M1.75 4.25c0-.83.67-1.5 1.5-1.5h2.9l1.5 1.75h5.1c.83 0 1.5.67 1.5 1.5v6c0 .83-.67 1.5-1.5 1.5h-9.5c-.83 0-1.5-.67-1.5-1.5v-7.75Z"
        fill={project ? 'currentColor' : 'none'}
        stroke="currentColor"
        strokeWidth="1.25"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function MoreButton({ label, onMenu }: { label: string; onMenu: (x: number, y: number) => void }) {
  return (
    <button
      type="button"
      className="icon tree-more"
      aria-label={label}
      aria-haspopup="menu"
      title="Azioni"
      onClick={(e) => {
        const box = e.currentTarget.getBoundingClientRect()
        onMenu(box.left, box.bottom + 2)
      }}
    >
      ⋯
    </button>
  )
}

/** The name of a row, typed again in place: Enter or leaving the field confirms, Escape gives up. */
function RenameInput({ name, label, onDone }: { name: string; label: string; onDone: (name: string | null) => void }) {
  const [text, setText] = useState(name)
  const input = useRef<HTMLInputElement>(null)
  const done = useRef(false)
  // Focused once the menu that asked for it is gone, or the menu would take the focus back.
  useEffect(() => {
    input.current?.focus()
    input.current?.select()
  }, [])
  const finish = (value: string | null) => {
    if (done.current) return
    done.current = true
    const next = value?.trim()
    onDone(next && next !== name ? next : null)
  }
  return (
    <input
      ref={input}
      type="text"
      className="tree-rename"
      aria-label={label}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => finish(text)}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.key === 'Enter') finish(text)
        if (e.key === 'Escape') finish(null)
      }}
    />
  )
}

const menuAt = (open: (x: number, y: number) => void) => (e: MouseEvent) => {
  e.preventDefault()
  e.stopPropagation()
  open(e.clientX, e.clientY)
}

export function ModelRows({ models, depth, ...tree }: TreeProps & { models: ModelHeader[]; depth: number }) {
  if (models.length === 0) return null
  return (
    <ul className="tree-models">
      {models.map((m) => {
        const active = m.id === tree.activeId
        const item: TreeItem = { kind: 'model', model: m }
        const tag = kindTag(m.metamodel, m.role, tree.summaries.find((s) => s.nsURI === m.metamodel)?.name ?? 'modello')
        const dot = <span className="tree-dot" style={{ background: metamodelColor(tree.summaries, m.metamodel) }} aria-hidden="true" />
        if (tree.renaming === m.id) {
          return (
            <li key={m.id} className="tree-row is-model is-renaming" style={indent(depth)}>
              {dot}
              <RenameInput name={m.name} label={`Nuovo nome di ${m.name}`} onDone={(name) => tree.onRename(item, name)} />
            </li>
          )
        }
        return (
          <li
            key={m.id}
            className={`tree-row is-model${active ? ' is-active' : ''}`}
            style={indent(depth)}
            draggable
            onDragStart={(e) => {
              e.stopPropagation()
              e.dataTransfer.effectAllowed = 'move'
              e.dataTransfer.setData('text/plain', m.name)
              tree.onDragStart(item)
            }}
            onDragEnd={tree.onDragEnd}
            onContextMenu={menuAt((x, y) => tree.onMenu(item, x, y))}
          >
            <button type="button" className="tree-main" onClick={() => tree.onOpenModel(m.id)} aria-current={active}>
              {dot}
              <span className="tree-name">
                {m.name}
                {tree.dirty(m.id) && (
                  <span title="Modifiche non salvate">
                    {' '}
                    •<span className="visually-hidden"> (modifiche non salvate)</span>
                  </span>
                )}
              </span>
              <span className="tree-tag">{tag}</span>
            </button>
            <MoreButton label={`Azioni su ${m.name}`} onMenu={(x, y) => tree.onMenu(item, x, y)} />
          </li>
        )
      })}
    </ul>
  )
}

/** A folder with what it holds: the folders inside it first, then its models. */
export function FolderRows({ node, ...tree }: TreeProps & { node: FolderNode }) {
  const depth = folderDepth(node.path) - 1
  const open = tree.isOpen(node.path)
  const count = countModels(node)
  const project = depth === 0
  const item: TreeItem = { kind: 'folder', node }
  const what = project ? 'progetto' : 'cartella'
  return (
    // Released anywhere on a folder, also on what it holds, a dragged thing goes in the folder.
    <section className="workspace-folder" aria-label={`Cartella ${node.path}`} {...tree.dropZone(node.path)}>
      {tree.renaming === node.path ? (
        <div className="tree-row is-folder is-renaming" style={indent(depth)}>
          <span className="tree-mark" aria-hidden="true" />
          <FolderIcon project={project} />
          <RenameInput name={node.name} label={`Nuovo nome ${project ? 'del progetto' : 'della cartella'} ${node.name}`} onDone={(name) => tree.onRename(item, name)} />
        </div>
      ) : (
        <div
          className={`tree-row is-folder${tree.dropTarget === node.path ? ' is-drop' : ''}`}
          style={indent(depth)}
          draggable
          onDragStart={(e) => {
            e.stopPropagation()
            e.dataTransfer.effectAllowed = 'move'
            e.dataTransfer.setData('text/plain', node.path)
            tree.onDragStart(item)
          }}
          onDragEnd={tree.onDragEnd}
          onContextMenu={menuAt((x, y) => tree.onMenu(item, x, y))}
        >
          <button type="button" className="tree-main" aria-expanded={open} onClick={() => tree.onToggle(node.path)}>
            <span className="tree-mark" aria-hidden="true">
              {open ? '▾' : '▸'}
            </span>
            <FolderIcon project={project} />
            <span className="tree-name">{node.name}</span>
            {count > 0 && (
              <span className="tree-count">
                {count}
                <span className="visually-hidden"> {count === 1 ? 'modello' : 'modelli'}</span>
              </span>
            )}
          </button>
          <MoreButton label={`Azioni ${project ? 'sul' : 'sulla'} ${what} ${node.path}`} onMenu={(x, y) => tree.onMenu(item, x, y)} />
        </div>
      )}
      {open && (
        <div className="workspace-folder-body">
          {node.children.map((child) => (
            <FolderRows key={child.path} node={child} {...tree} />
          ))}
          <ModelRows models={node.models} depth={depth + 1} {...tree} />
          {node.children.length === 0 && node.models.length === 0 && (
            <p className="hint tree-empty" style={indent(depth + 1)}>
              Vuota
            </p>
          )}
        </div>
      )}
    </section>
  )
}
