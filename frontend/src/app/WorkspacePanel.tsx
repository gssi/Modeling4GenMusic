import { type DragEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ModelHeader } from '../api/types'
import { ContextMenu, type MenuItem } from './ContextMenu'
import {
  type FolderNode,
  type Movable,
  MAX_FOLDER_DEPTH,
  ancestors,
  canMove,
  filterTree,
  folderDepth,
  folderPaths,
  folderTree,
  isInside,
  movedPath,
  parentFolder,
  readClosedFolders,
  writeClosedFolders,
} from './folders'
import { useStudio } from './store'
import { CreateFolderDialog, CreateModelDialog, DeleteFolderDialog, DeleteModelDialog, MoveDialog } from './WorkspaceDialogs'
import { FolderRows, ModelRows, type TreeItem } from './WorkspaceTree'

type Asked =
  | { kind: 'new-model'; folder: string }
  | { kind: 'new-folder'; parent: FolderNode }
  | { kind: 'move'; item: TreeItem }
  | { kind: 'delete-model'; model: ModelHeader }
  | { kind: 'delete-folder'; node: FolderNode }

const movable = (item: TreeItem): Movable =>
  item.kind === 'model' ? { kind: 'model', id: item.model.id, folder: item.model.folder ?? '' } : { kind: 'folder', path: item.node.path }

/** What a menu is about: a row of the tree, or the workspace when it opens on no row. */
type MenuTarget = TreeItem | { kind: 'workspace' }

/**
 * The workspace as one tree: projects at the top, folders inside them, the models as their leaves.
 * What can be done on a row is in its menu; rows are moved by dragging them on a folder.
 */
export function WorkspacePanel() {
  const summaries = useStudio((s) => s.summaries)
  const models = useStudio((s) => s.models)
  const folders = useStudio((s) => s.folders)
  const activeId = useStudio((s) => s.activeId)
  const open = useStudio((s) => s.open)
  const revealed = useStudio((s) => s.revealed)
  const { openModel, importModel, moveModel, moveFolder, renameModel, notify } = useStudio.getState()
  const [asked, setAsked] = useState<Asked | null>(null)
  const [menu, setMenu] = useState<{ target: MenuTarget; x: number; y: number } | null>(null)
  const [renaming, setRenaming] = useState<string | null>(null)
  const [dragged, setDragged] = useState<TreeItem | null>(null)
  const [dropTarget, setDropTarget] = useState<string | null>(null)
  const [closed, setClosed] = useState(readClosedFolders)
  const [query, setQuery] = useState('')
  const fileInput = useRef<HTMLInputElement>(null)
  const importFolder = useRef('')
  const panel = useRef<HTMLElement>(null)

  const tree = useMemo(() => folderTree(models, folders), [models, folders])
  const searching = query.trim() !== ''
  const shown = useMemo(() => filterTree(tree, query), [tree, query])
  const paths = useMemo(() => folderPaths(tree), [tree])

  const keepClosed = useCallback((change: (paths: string[]) => string[]) => {
    setClosed((current) => {
      const next = change(current)
      if (next.length === current.length && next.every((p, i) => p === current[i])) return current
      writeClosedFolders(next)
      return next
    })
  }, [])
  const reveal = useCallback((path: string) => keepClosed((list) => list.filter((p) => !ancestors(path).includes(p))), [keepClosed])
  const toggle = (path: string) => keepClosed((list) => (list.includes(path) ? list.filter((p) => p !== path) : [...list, path]))
  const scrollTo = (selector: string) => requestAnimationFrame(() => panel.current?.querySelector(selector)?.scrollIntoView({ block: 'nearest' }))

  // The model being worked on is always in sight: its folders open and the panel scrolls to it.
  const activeFolder = models.find((m) => m.id === activeId)?.folder
  useEffect(() => {
    if (activeFolder) reveal(activeFolder)
    const frame = scrollTo('[aria-current="true"]')
    return () => cancelAnimationFrame(frame)
  }, [activeId, activeFolder, reveal])

  // A folder asked for from elsewhere, as from the path of an open model.
  useEffect(() => {
    if (!revealed) return
    reveal(revealed.path)
    const frame = scrollTo(`[aria-label="Cartella ${CSS.escape(revealed.path)}"]`)
    return () => cancelAnimationFrame(frame)
  }, [revealed, reveal])

  const chooseFiles = (folder: string) => {
    importFolder.current = folder
    fileInput.current?.click()
  }

  /** Puts a row in the folder `target` ('' for the top), when it can go there. */
  const move = async (item: TreeItem, target: string) => {
    if (!canMove(tree, movable(item), target)) return
    if (item.kind === 'model') {
      await moveModel(item.model.id, target)
    } else {
      const from = item.node.path
      const to = target ? `${target}/${item.node.name}` : item.node.name
      if (await moveFolder(from, to)) keepClosed((list) => list.map((p) => movedPath(p, from, to)))
    }
    if (target) reveal(target)
  }

  const rename = (item: TreeItem, name: string | null) => {
    setRenaming(null)
    if (!name) return
    if (item.kind === 'model') {
      void renameModel(item.model.id, name)
      return
    }
    const from = item.node.path
    const parent = parentFolder(from)
    if (name.includes('/')) {
      notify({ kind: 'error', text: 'Il nome di una cartella non può contenere «/».' })
    } else if (folders.includes(parent ? `${parent}/${name}` : name)) {
      notify({ kind: 'error', text: `Qui c’è già una cartella «${name}».` })
    } else {
      const to = parent ? `${parent}/${name}` : name
      void moveFolder(from, to).then((done) => done && keepClosed((list) => list.map((p) => movedPath(p, from, to))))
    }
  }

  const menuItems = (target: MenuTarget): MenuItem[] => {
    if (target.kind === 'workspace') {
      return [
        { label: 'Nuovo modello…', onSelect: () => setAsked({ kind: 'new-model', folder: '' }) },
        { label: 'Nuovo progetto…', onSelect: () => setAsked({ kind: 'new-folder', parent: tree }) },
        { label: 'Importa XMI o YAML…', onSelect: () => chooseFiles('') },
      ]
    }
    if (target.kind === 'model') {
      return [
        { label: 'Apri', onSelect: () => void openModel(target.model.id) },
        { label: 'Rinomina', separated: true, onSelect: () => setRenaming(target.model.id) },
        { label: 'Sposta in…', onSelect: () => setAsked({ kind: 'move', item: target }) },
        { label: 'Elimina…', danger: true, separated: true, onSelect: () => setAsked({ kind: 'delete-model', model: target.model }) },
      ]
    }
    const { node } = target
    return [
      { label: 'Nuovo modello…', onSelect: () => setAsked({ kind: 'new-model', folder: node.path }) },
      {
        label: 'Nuova cartella…',
        disabled: folderDepth(node.path) >= MAX_FOLDER_DEPTH,
        onSelect: () => setAsked({ kind: 'new-folder', parent: node }),
      },
      { label: 'Importa XMI o YAML qui…', onSelect: () => chooseFiles(node.path) },
      { label: 'Rinomina', separated: true, onSelect: () => setRenaming(node.path) },
      { label: 'Sposta in…', onSelect: () => setAsked({ kind: 'move', item: target }) },
      { label: 'Elimina…', danger: true, separated: true, onSelect: () => setAsked({ kind: 'delete-folder', node }) },
    ]
  }

  const endDrag = () => {
    setDragged(null)
    setDropTarget(null)
  }
  // The innermost folder under the pointer answers, also to say no: what is outside it is not asked.
  const dropZone = (path: string) => ({
    onDragOver: (e: DragEvent) => {
      if (!dragged) return
      e.stopPropagation()
      const allowed = canMove(tree, movable(dragged), path)
      if (allowed) {
        e.preventDefault()
        e.dataTransfer.dropEffect = 'move'
      }
      setDropTarget(allowed ? path : null)
    },
    onDrop: (e: DragEvent) => {
      if (!dragged) return
      e.preventDefault()
      e.stopPropagation()
      const item = dragged
      endDrag()
      void move(item, path)
    },
  })

  const rows = {
    summaries,
    activeId,
    dirty: (id: string) => !!open[id]?.dirty,
    isOpen: (path: string) => searching || !closed.includes(path),
    onToggle: toggle,
    onOpenModel: (id: string) => void openModel(id),
    onMenu: (target: TreeItem, x: number, y: number) => setMenu({ target, x, y }),
    renaming,
    onRename: rename,
    dropTarget,
    onDragStart: setDragged,
    onDragEnd: endDrag,
    dropZone,
  }
  const empty = tree.children.length === 0 && tree.models.length === 0
  const nothingFound = !empty && shown.children.length === 0 && shown.models.length === 0
  const moving = asked?.kind === 'move' ? asked.item : null

  return (
    <nav
      ref={panel}
      className={`workspace${dropTarget === '' ? ' is-drop' : ''}`}
      aria-label="Modelli del workspace"
      {...dropZone('')}
      onDragLeave={(e) => {
        if (!(e.relatedTarget instanceof Node) || !e.currentTarget.contains(e.relatedTarget)) setDropTarget(null)
      }}
      onContextMenu={(e) => {
        if (e.target instanceof HTMLInputElement) return
        e.preventDefault()
        setMenu({ target: { kind: 'workspace' }, x: e.clientX, y: e.clientY })
      }}
    >
      <div className="workspace-head">
        <div className="workspace-title">
          <h2>Workspace</h2>
          <button type="button" title="Carica modelli da file XMI o YAML" onClick={() => chooseFiles('')}>
            Importa
          </button>
        </div>
        <div className="workspace-tools">
          <button type="button" className="primary" onClick={() => setAsked({ kind: 'new-model', folder: '' })}>
            Nuovo modello
          </button>
          <button type="button" onClick={() => setAsked({ kind: 'new-folder', parent: tree })}>
            Nuovo progetto
          </button>
        </div>
        <input
          ref={fileInput}
          type="file"
          accept=".xmi,.yaml,.yml,application/xml,text/xml,application/yaml"
          multiple
          hidden
          onChange={async (e) => {
            const files = [...(e.target.files ?? [])]
            e.target.value = ''
            for (const file of files) await importModel(file, undefined, importFolder.current || undefined)
          }}
        />
        {!empty && (
          <input
            type="search"
            className="workspace-search"
            aria-label="Cerca tra i modelli"
            placeholder="Cerca per nome"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setQuery('')
            }}
          />
        )}
      </div>

      {empty && <p className="hint">Il workspace è vuoto. Crea un progetto per raccogliere i modelli che vanno insieme, oppure importa un file XMI o YAML.</p>}
      {nothingFound && <p className="hint">Nessun modello o cartella con «{query.trim()}» nel nome.</p>}
      {shown.children.map((child) => (
        <FolderRows key={child.path} node={child} {...rows} />
      ))}
      {shown.models.length > 0 && (
        <section className="workspace-loose" aria-label="Modelli fuori dai progetti">
          {shown.children.length > 0 && <h3>Fuori dai progetti</h3>}
          <ModelRows models={shown.models} depth={0} {...rows} />
        </section>
      )}

      {menu && (
        <ContextMenu
          label={menu.target.kind === 'model' ? `Azioni su ${menu.target.model.name}` : menu.target.kind === 'folder' ? `Azioni su ${menu.target.node.path}` : 'Azioni sul workspace'}
          x={menu.x}
          y={menu.y}
          items={menuItems(menu.target)}
          onClose={() => setMenu(null)}
        />
      )}
      {asked?.kind === 'new-model' && <CreateModelDialog summaries={summaries} folders={paths} folder={asked.folder} onClose={() => setAsked(null)} />}
      {asked?.kind === 'new-folder' && (
        <CreateFolderDialog parent={asked.parent.path} taken={asked.parent.children.map((c) => c.name)} onCreated={reveal} onClose={() => setAsked(null)} />
      )}
      {moving && (
        <MoveDialog
          what={moving.kind === 'model' ? `il modello «${moving.model.name}»` : `${moving.node.path.includes('/') ? 'la cartella' : 'il progetto'} «${moving.node.name}»`}
          destinations={['', ...paths].filter((path) => canMove(tree, movable(moving), path))}
          top={moving.kind === 'model' ? 'Fuori dai progetti' : 'In cima al workspace, come progetto'}
          onMove={(target) => void move(moving, target)}
          onClose={() => setAsked(null)}
        />
      )}
      {asked?.kind === 'delete-model' && <DeleteModelDialog model={asked.model} onClose={() => setAsked(null)} />}
      {asked?.kind === 'delete-folder' && (
        <DeleteFolderDialog
          node={asked.node}
          // A folder made again under the same name starts open.
          onDeleted={(path) => keepClosed((list) => list.filter((p) => !isInside(p, path)))}
          onClose={() => setAsked(null)}
        />
      )}
    </nav>
  )
}
