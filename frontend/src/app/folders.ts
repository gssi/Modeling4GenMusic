import type { ModelHeader } from '../api/types'

/**
 * Folders of the workspace. A folder is named by its whole path (`Classe 3/Giulia`); the ones at the
 * top are the projects. It is kept by the server on its own, so it can be empty.
 */
export interface FolderNode {
  /** Last level of the path, shown in the panel. */
  name: string
  /** Whole path, '' for the top of the workspace. */
  path: string
  models: ModelHeader[]
  children: FolderNode[]
}

/** How deep the server lets folders be nested. */
export const MAX_FOLDER_DEPTH = 4

/** The path as the server keeps it: levels trimmed, no empty ones; '' for no folder. */
export function folderPath(text: string | undefined): string {
  return (text ?? '')
    .split('/')
    .map((level) => level.trim())
    .filter(Boolean)
    .join('/')
}

export function folderDepth(path: string): number {
  return path ? path.split('/').length : 0
}

/** The path as it is read: «Classe 3 / Giulia». */
export function folderLabel(path: string): string {
  return path.split('/').join(' / ')
}

/** The folder itself or one inside it. */
export function isInside(path: string, ancestor: string): boolean {
  return ancestor === '' || path === ancestor || path.startsWith(`${ancestor}/`)
}

/** The folders a path goes through, outermost first, the path itself last. */
export function ancestors(path: string): string[] {
  const levels = path.split('/').filter(Boolean)
  return levels.map((_, i) => levels.slice(0, i + 1).join('/'))
}

/**
 * The workspace as a tree: the given folders, also when empty, and the ones the models are in.
 * Folders in alphabetical order, models in the order given.
 */
export function folderTree(models: ModelHeader[], folders: string[] = []): FolderNode {
  const root: FolderNode = { name: '', path: '', models: [], children: [] }
  const nodeAt = (path: string): FolderNode => {
    let node = root
    for (const level of folderPath(path).split('/').filter(Boolean)) {
      let child = node.children.find((c) => c.name === level)
      if (!child) {
        child = { name: level, path: node.path ? `${node.path}/${level}` : level, models: [], children: [] }
        node.children.push(child)
        node.children.sort((a, b) => a.name.localeCompare(b.name, 'it', { numeric: true }))
      }
      node = child
    }
    return node
  }
  folders.forEach(nodeAt)
  for (const model of models) nodeAt(model.folder ?? '').models.push(model)
  return root
}

/** Every folder of the tree in the order it is shown, parents before what they contain. */
export function folderPaths(tree: FolderNode): string[] {
  return tree.children.flatMap((child) => [child.path, ...folderPaths(child)])
}

export function countModels(node: FolderNode): number {
  return node.models.length + node.children.reduce((sum, child) => sum + countModels(child), 0)
}

/**
 * What of the tree answers a search: the models whose name contains the text, with the folders that
 * lead to them. A folder whose own name contains it is kept with all it holds.
 */
export function filterTree(tree: FolderNode, query: string): FolderNode {
  const text = query.trim().toLocaleLowerCase('it')
  if (!text) return tree
  const has = (name: string) => name.toLocaleLowerCase('it').includes(text)
  const filter = (node: FolderNode): FolderNode => ({
    ...node,
    models: node.models.filter((m) => has(m.name)),
    children: node.children.flatMap((child) => {
      if (has(child.name)) return [child]
      const kept = filter(child)
      return kept.models.length > 0 || kept.children.length > 0 ? [kept] : []
    }),
  })
  return filter(tree)
}

/** A model with where it is: «Classe 3 / Giulia / Scala di Do». */
export function modelPath(model: Pick<ModelHeader, 'name' | 'folder'>): string {
  const folder = folderPath(model.folder)
  return folder ? `${folderLabel(folder)} / ${model.name}` : model.name
}

/** The folder a path is in, '' for a project. */
export function parentFolder(path: string): string {
  return path.split('/').slice(0, -1).join('/')
}

export function findFolder(tree: FolderNode, path: string): FolderNode | undefined {
  let node: FolderNode | undefined = tree
  for (const level of path.split('/').filter(Boolean)) node = node?.children.find((c) => c.name === level)
  return node
}

/** What can be moved in the tree: a model, known by the folder it is in, or a folder. */
export type Movable = { kind: 'model'; id: string; folder: string } | { kind: 'folder'; path: string }

/**
 * Whether the item may go in the folder `target` ('' for the top of the workspace). Not where it
 * already is; and a folder neither inside itself, nor where its name is taken, nor so deep that what
 * it holds would pass the limit of the server.
 */
export function canMove(tree: FolderNode, item: Movable, target: string): boolean {
  const destination = findFolder(tree, target)
  if (!destination) return false
  if (item.kind === 'model') return folderPath(item.folder) !== target
  const moved = findFolder(tree, item.path)
  if (!moved || parentFolder(item.path) === target || isInside(target, item.path)) return false
  if (destination.children.some((c) => c.name === moved.name)) return false
  const levels = (node: FolderNode): number => 1 + Math.max(0, ...node.children.map(levels))
  return folderDepth(target) + levels(moved) <= MAX_FOLDER_DEPTH
}

/** The path a folder, or one inside it, has after the folder `from` became `to`; others stay as they are. */
export function movedPath(path: string, from: string, to: string): string {
  return path === from || path.startsWith(`${from}/`) ? to + path.slice(from.length) : path
}

const CLOSED_KEY = 'studio.folders.closed'

export function readClosedFolders(): string[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(CLOSED_KEY) ?? '[]')
    return Array.isArray(stored) ? stored.filter((p): p is string => typeof p === 'string') : []
  } catch {
    return []
  }
}

export function writeClosedFolders(paths: string[]): void {
  try {
    localStorage.setItem(CLOSED_KEY, JSON.stringify(paths))
  } catch {
    // the panel still works, it only forgets which folders were closed
  }
}
