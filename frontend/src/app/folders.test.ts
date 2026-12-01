import { describe, expect, it } from 'vitest'
import type { ModelHeader } from '../api/types'
import {
  ancestors,
  canMove,
  countModels,
  filterTree,
  findFolder,
  folderDepth,
  folderLabel,
  folderPath,
  folderPaths,
  folderTree,
  isInside,
  modelPath,
  movedPath,
  parentFolder,
} from './folders'

const model = (id: string, folder?: string): ModelHeader => ({ id, name: id, metamodel: 'http://music/profile', version: 1, folder })

describe('workspace folders', () => {
  const models = [model('a'), model('b', 'Esperimento/C2'), model('c', 'Giulia'), model('d', 'Esperimento/C10'), model('e', 'Esperimento'), model('f', ' Esperimento / C2 ')]

  it('normalises a path', () => {
    expect(folderPath(' Classe 3 // Pianoforte/ ')).toBe('Classe 3/Pianoforte')
    expect(folderPath('  ')).toBe('')
    expect(folderPath(undefined)).toBe('')
  })

  it('reads a path', () => {
    expect(folderDepth('')).toBe(0)
    expect(folderDepth('Classe 3/Pianoforte')).toBe(2)
    expect(folderLabel('Classe 3/Pianoforte')).toBe('Classe 3 / Pianoforte')
    expect(ancestors('a/b/c')).toEqual(['a', 'a/b', 'a/b/c'])
    expect(ancestors('')).toEqual([])
    expect(isInside('Classe 3/Pianoforte', 'Classe 3')).toBe(true)
    expect(isInside('Classe 3', 'Classe 3')).toBe(true)
    expect(isInside('Classe 30', 'Classe 3')).toBe(false)
    expect(isInside('Classe 3', '')).toBe(true)
  })

  it('arranges the models by folder, keeping the ones without a folder at the top', () => {
    const tree = folderTree(models)
    expect(tree.models.map((m) => m.id)).toEqual(['a'])
    expect(tree.children.map((c) => c.path)).toEqual(['Esperimento', 'Giulia'])
    const experiment = tree.children[0]
    expect(experiment.models.map((m) => m.id)).toEqual(['e'])
    // numbers sort as numbers: C2 before C10
    expect(experiment.children.map((c) => [c.name, c.path, c.models.map((m) => m.id)])).toEqual([
      ['C2', 'Esperimento/C2', ['b', 'f']],
      ['C10', 'Esperimento/C10', ['d']],
    ])
    expect(countModels(experiment)).toBe(4)
    expect(countModels(tree)).toBe(6)
  })

  it('keeps the folders that hold no model', () => {
    const tree = folderTree(models, ['Vuota', 'Giulia/Compiti', 'Esperimento'])
    expect(folderPaths(tree)).toEqual(['Esperimento', 'Esperimento/C2', 'Esperimento/C10', 'Giulia', 'Giulia/Compiti', 'Vuota'])
    expect(countModels(tree.children[2])).toBe(0)
    expect(folderPaths(folderTree([model('a')]))).toEqual([])
  })

  it('searches the models by name, with the folders that lead to them', () => {
    const tree = folderTree([model('Scala', 'Classe 3/Pianoforte'), model('Arpeggio', 'Classe 3'), model('scale minori'), model('Altro', 'Scale')], ['Vuota'])
    const found = filterTree(tree, ' SCAL ')
    expect(found.models.map((m) => m.id)).toEqual(['scale minori'])
    // «Scale» answers by its own name, so it keeps what it holds
    expect(folderPaths(found)).toEqual(['Classe 3', 'Classe 3/Pianoforte', 'Scale'])
    expect(found.children[0].models).toEqual([])
    expect(found.children[1].models.map((m) => m.id)).toEqual(['Altro'])
    expect(filterTree(tree, '  ')).toBe(tree)
    expect(folderPaths(filterTree(tree, 'zzz'))).toEqual([])
  })

  it('says where a model is', () => {
    expect(modelPath({ name: 'Scala', folder: 'Classe 3/Giulia' })).toBe('Classe 3 / Giulia / Scala')
    expect(modelPath({ name: 'Scala' })).toBe('Scala')
    expect(parentFolder('Classe 3/Giulia')).toBe('Classe 3')
    expect(parentFolder('Classe 3')).toBe('')
  })

  it('lets a model go in any folder but its own', () => {
    const tree = folderTree([model('a', 'A/B'), model('b')], ['C'])
    const a = { kind: 'model' as const, id: 'a', folder: 'A/B' }
    expect(canMove(tree, a, 'A/B')).toBe(false)
    expect(canMove(tree, a, 'A')).toBe(true)
    expect(canMove(tree, a, '')).toBe(true)
    expect(canMove(tree, a, 'Nowhere')).toBe(false)
    expect(canMove(tree, { kind: 'model', id: 'b', folder: '' }, '')).toBe(false)
    expect(canMove(tree, { kind: 'model', id: 'b', folder: '' }, 'C')).toBe(true)
  })

  it('lets a folder go where it fits', () => {
    const tree = folderTree([], ['A/B/C', 'D/E/F', 'G/B', 'H'])
    const folder = (path: string) => ({ kind: 'folder' as const, path })
    expect(findFolder(tree, 'A/B')?.children.map((c) => c.path)).toEqual(['A/B/C'])
    // not where it is, not inside itself
    expect(canMove(tree, folder('A/B'), 'A')).toBe(false)
    expect(canMove(tree, folder('A'), 'A/B')).toBe(false)
    expect(canMove(tree, folder('A'), '')).toBe(false)
    expect(canMove(tree, folder('A/B'), '')).toBe(true)
    // a name can be only once in a folder
    expect(canMove(tree, folder('A/B'), 'G')).toBe(false)
    // four levels at most, counting what the folder holds
    expect(canMove(tree, folder('A'), 'H')).toBe(true)
    expect(canMove(tree, folder('A'), 'D')).toBe(true)
    expect(canMove(tree, folder('A'), 'D/E')).toBe(false)
    expect(canMove(tree, folder('H'), 'D/E/F')).toBe(true)
  })

  it('follows a folder that was moved', () => {
    expect(movedPath('A/B/C', 'A/B', 'X')).toBe('X/C')
    expect(movedPath('A/B', 'A/B', 'X')).toBe('X')
    expect(movedPath('A/Bc', 'A/B', 'X')).toBe('A/Bc')
  })
})
