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
  const models = [model('a'), model('b', 'Experiment/C2'), model('c', 'Giulia'), model('d', 'Experiment/C10'), model('e', 'Experiment'), model('f', ' Experiment / C2 ')]

  it('normalises a path', () => {
    expect(folderPath(' Class 3 // Piano/ ')).toBe('Class 3/Piano')
    expect(folderPath('  ')).toBe('')
    expect(folderPath(undefined)).toBe('')
  })

  it('reads a path', () => {
    expect(folderDepth('')).toBe(0)
    expect(folderDepth('Class 3/Piano')).toBe(2)
    expect(folderLabel('Class 3/Piano')).toBe('Class 3 / Piano')
    expect(ancestors('a/b/c')).toEqual(['a', 'a/b', 'a/b/c'])
    expect(ancestors('')).toEqual([])
    expect(isInside('Class 3/Piano', 'Class 3')).toBe(true)
    expect(isInside('Class 3', 'Class 3')).toBe(true)
    expect(isInside('Class 30', 'Class 3')).toBe(false)
    expect(isInside('Class 3', '')).toBe(true)
  })

  it('arranges the models by folder, keeping the ones without a folder at the top', () => {
    const tree = folderTree(models)
    expect(tree.models.map((m) => m.id)).toEqual(['a'])
    expect(tree.children.map((c) => c.path)).toEqual(['Experiment', 'Giulia'])
    const experiment = tree.children[0]
    expect(experiment.models.map((m) => m.id)).toEqual(['e'])
    // numbers sort as numbers: C2 before C10
    expect(experiment.children.map((c) => [c.name, c.path, c.models.map((m) => m.id)])).toEqual([
      ['C2', 'Experiment/C2', ['b', 'f']],
      ['C10', 'Experiment/C10', ['d']],
    ])
    expect(countModels(experiment)).toBe(4)
    expect(countModels(tree)).toBe(6)
  })

  it('keeps the folders that hold no model', () => {
    const tree = folderTree(models, ['Spare', 'Giulia/Homework', 'Experiment'])
    expect(folderPaths(tree)).toEqual(['Experiment', 'Experiment/C2', 'Experiment/C10', 'Giulia', 'Giulia/Homework', 'Spare'])
    expect(countModels(tree.children[2])).toBe(0)
    expect(folderPaths(folderTree([model('a')]))).toEqual([])
  })

  it('searches the models by name, with the folders that lead to them', () => {
    const tree = folderTree([model('Scale', 'Class 3/Piano'), model('Arpeggio', 'Class 3'), model('minor scales'), model('Other', 'Scales')], ['Spare'])
    const found = filterTree(tree, ' SCAL ')
    expect(found.models.map((m) => m.id)).toEqual(['minor scales'])
    // “Scales” answers by its own name, so it keeps what it holds
    expect(folderPaths(found)).toEqual(['Class 3', 'Class 3/Piano', 'Scales'])
    expect(found.children[0].models).toEqual([])
    expect(found.children[1].models.map((m) => m.id)).toEqual(['Other'])
    expect(filterTree(tree, '  ')).toBe(tree)
    expect(folderPaths(filterTree(tree, 'zzz'))).toEqual([])
  })

  it('says where a model is', () => {
    expect(modelPath({ name: 'Scale', folder: 'Class 3/Giulia' })).toBe('Class 3 / Giulia / Scale')
    expect(modelPath({ name: 'Scale' })).toBe('Scale')
    expect(parentFolder('Class 3/Giulia')).toBe('Class 3')
    expect(parentFolder('Class 3')).toBe('')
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
