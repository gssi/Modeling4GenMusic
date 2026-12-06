import { describe, expect, it } from 'vitest'
import type { ModelObject } from '../api/types'
import { EXERCISE, PROFILE, metamodels } from './testModel'
import { fromYaml, fromYamlFile, toYaml, toYamlFile } from './yamlSyntax'

const leaf = (id: string, eClass: string, attributes: ModelObject['attributes'] = {}): ModelObject => ({
  id,
  eClass,
  attributes,
  contents: {},
  references: {},
})

const intent: ModelObject[] = [
  {
    id: 'intent',
    eClass: 'ExerciseSpec',
    attributes: { key: 'G', bars: 8 },
    contents: {
      constraints: [
        {
          id: 'c1',
          eClass: 'ContainsPattern',
          attributes: { strength: 'A', minOccurrences: 1 },
          contents: { pattern: [leaf('p1', 'Pattern', { expression: '8. 16' })] },
          references: {},
        },
        leaf('c2', 'ExcludesPattern', { strength: 'B' }),
      ],
    },
    references: { learner: [{ model: 'giulia.profile', id: 'giulia' }], related: [{ id: 'c1' }] },
  },
]

const learner: ModelObject[] = [
  {
    id: 'giulia',
    eClass: 'Learner',
    attributes: { name: 'giulia', instrument: 'A', comfortableBpm: 72 },
    contents: {
      skills: [leaf('skill_rhythm', 'Skill', { area: 'A', level: 2 }), leaf('skill_pitch', 'Skill', { area: 'B', level: 3 })],
      needs: [{ id: 'need1', eClass: 'Need', attributes: {}, contents: { slots: [leaf('slot1', 'Slot', { value: '1.5' })] }, references: {} }],
    },
    references: {},
  },
]

const read = (text: string, nsURI = EXERCISE) => {
  const result = fromYaml(text, metamodels, nsURI)
  if (!result.ok) throw new Error(result.problems.map((p) => `${p.line}:${p.column} ${p.reason}`).join('\n'))
  return result
}

const problems = (text: string, nsURI = EXERCISE) => {
  const result = fromYaml(text, metamodels, nsURI)
  return result.ok ? [] : result.problems
}

describe('yaml syntax: writing', () => {
  it('writes class and id first, then the features in the order of the metamodel', () => {
    expect(toYaml(intent, metamodels, EXERCISE)).toBe(
      [
        'class: ExerciseSpec',
        'id: intent',
        'key: G',
        'bars: 8',
        'learner: giulia.profile#giulia',
        'constraints:',
        '  - class: ContainsPattern',
        '    id: c1',
        '    strength: A',
        '    minOccurrences: 1',
        '    pattern:',
        '      id: p1',
        '      expression: 8. 16',
        '  - class: ExcludesPattern',
        '    id: c2',
        '    strength: B',
        'related: c1',
        '',
      ].join('\n'),
    )
  })

  it('leaves the class out where only one can stand', () => {
    const text = toYaml(learner, metamodels, PROFILE)
    expect(text).toContain('class: Learner')
    expect(text).not.toContain('class: Skill')
    expect(text).not.toContain('class: Slot')
  })

  it('quotes a string that would read as a number', () => {
    expect(toYaml(learner, metamodels, PROFILE)).toContain('value: "1.5"')
  })

  it('writes nothing for a model without objects', () => {
    expect(toYaml([], metamodels, EXERCISE)).toBe('')
  })
})

describe('yaml syntax: round trip', () => {
  it('gives back the same objects', () => {
    expect(read(toYaml(intent, metamodels, EXERCISE)).roots).toEqual(intent)
    expect(read(toYaml(learner, metamodels, PROFILE), PROFILE).roots).toEqual(learner)
  })

  it('keeps several roots as a list', () => {
    const two = [...learner, { ...leaf('other', 'Learner', { name: 'other' }) }]
    const text = toYaml(two, metamodels, PROFILE)
    expect(text.startsWith('- class: Learner')).toBe(true)
    expect(read(text, PROFILE).roots).toEqual(two)
  })

  it('keeps an id with a hash in the extended form of a reference', () => {
    const odd: ModelObject[] = [
      {
        ...leaf('s', 'ExerciseSpec'),
        contents: { constraints: [leaf('a#b', 'ExcludesPattern')] },
        references: { related: [{ id: 'a#b' }], learner: [{ model: 'm', id: 'x#y' }] },
      },
    ]
    expect(read(toYaml(odd, metamodels, EXERCISE)).roots).toEqual(odd)
  })

  it('reads an empty text as a model without objects', () => {
    expect(read('').roots).toEqual([])
    expect(read('# only a comment\n').roots).toEqual([])
  })

  it('keeps the unresolved mark of the references it was written from', () => {
    const marked: ModelObject[] = [{ ...leaf('s', 'ExerciseSpec'), references: { learner: [{ model: 'gone', id: 'x', unresolved: true }] } }]
    const result = fromYaml(toYaml(marked, metamodels, EXERCISE), metamodels, EXERCISE, marked)
    expect(result.ok && result.roots).toEqual(marked)
  })
})

describe('yaml syntax: reading', () => {
  it('finds the class when only one can stand there', () => {
    const { roots } = read('id: giulia\nname: giulia\nskills:\n  - id: s1\n    level: 2\n', PROFILE)
    expect(roots[0].eClass).toBe('Learner')
    expect(roots[0].contents.skills[0].eClass).toBe('Skill')
  })

  it('gives an id to the objects written without one, away from the written ids', () => {
    const { roots } = read('class: Learner\nid: giulia\nskills:\n  - level: 1\n  - id: skill1\n    level: 2\n  - level: 3\n', PROFILE)
    expect(roots[0].contents.skills.map((s) => s.id)).toEqual(['skill2', 'skill1', 'skill3'])
  })

  it('reads a string attribute as it is written, a number too', () => {
    const { roots } = read('class: ExerciseSpec\nid: s\nkey: 5\n')
    expect(roots[0].attributes.key).toBe('5')
    expect(read('class: ExerciseSpec\nid: s\nkey: yes\n').roots[0].attributes.key).toBe('yes')
  })

  it('takes a single object where a list is expected, and skips an empty key', () => {
    const { roots } = read('class: ExerciseSpec\nid: s\nkey:\nconstraints:\n  class: ExcludesPattern\n  id: c\n')
    expect(roots[0].attributes).toEqual({})
    expect(roots[0].contents.constraints.map((c) => c.id)).toEqual(['c'])
  })

  it('tells the line where each object starts', () => {
    const { lines } = read(toYaml(intent, metamodels, EXERCISE))
    expect(lines).toEqual({ intent: 1, c1: 7, p1: 12, c2: 14 })
  })
})

describe('yaml syntax: problems', () => {
  const at = (text: string, nsURI = EXERCISE) => problems(text, nsURI).map((p) => `${p.line}:${p.column}`)
  const reasons = (text: string, nsURI = EXERCISE) => problems(text, nsURI).map((p) => p.reason).join('\n')

  it('reports text that is not YAML, with its position', () => {
    const found = problems('class: ExerciseSpec\nid: s\nkey: [G\n')
    expect(found.length).toBeGreaterThan(0)
    expect(found[0].reason).toMatch(/^YAML non valido/)
    expect(found[0].line).toBeGreaterThanOrEqual(3)
  })

  it('reports a key the class does not have, and names the ones it has', () => {
    const text = 'class: ExerciseSpec\nid: s\ntempo: 90\n'
    expect(at(text)).toEqual(['3:1'])
    expect(reasons(text)).toContain('«tempo» non è una chiave di «ExerciseSpec»')
    expect(reasons(text)).toContain('«bars»')
  })

  it('reports an unknown class, an abstract one and one that cannot stand there', () => {
    expect(reasons('class: Exercise\nid: s\n')).toContain('La classe «Exercise» non esiste')
    expect(reasons('class: ExerciseSpec\nid: s\nconstraints:\n  - class: Constraint\n')).toContain('astratta')
    const misplaced = 'class: ExerciseSpec\nid: s\nconstraints:\n  - class: Pattern\n'
    expect(at(misplaced)).toEqual(['4:12'])
    expect(reasons(misplaced)).toContain('Qui non può stare un elemento «Pattern»')
  })

  it('asks for the class when more than one can stand there', () => {
    const text = 'class: ExerciseSpec\nid: s\nconstraints:\n  - id: c\n'
    expect(at(text)).toEqual(['4:5'])
    expect(reasons(text)).toContain('«ContainsPattern», «ExcludesPattern»')
  })

  it('reports a value of the wrong type', () => {
    expect(reasons('class: ExerciseSpec\nid: s\nbars: otto\n')).toContain('«bars» vuole un numero intero')
    expect(reasons('class: ExerciseSpec\nid: s\nbars: 8.5\n')).toContain('«bars» vuole un numero intero')
    expect(reasons('class: ExerciseSpec\nid: s\nkey: [G, D]\n')).toContain('un solo valore')
  })

  it('reports a value that is not a literal of the enum', () => {
    const text = 'class: ExerciseSpec\nid: s\nconstraints:\n  - class: ExcludesPattern\n    strength: HARD\n'
    expect(at(text)).toEqual(['5:15'])
    expect(reasons(text)).toContain('Valori ammessi: A, B')
  })

  it('reports more elements than the reference admits', () => {
    const text = 'class: ExerciseSpec\nid: s\nlearner: [m#a, m#b]\n'
    expect(reasons(text)).toContain('«learner» ammette al massimo un elemento')
  })

  it('reports an id used twice', () => {
    const text = 'class: ExerciseSpec\nid: s\nconstraints:\n  - class: ExcludesPattern\n    id: s\n'
    expect(at(text)).toEqual(['5:9'])
    expect(reasons(text)).toContain('già usato')
  })

  it('reports a reference to an id the model does not have', () => {
    const text = 'class: ExerciseSpec\nid: s\nrelated: c9\n'
    expect(at(text)).toEqual(['3:10'])
    expect(reasons(text)).toContain('non c’è un elemento con id «c9»')
  })

  it('reports every problem of the text, in order', () => {
    expect(at('class: ExerciseSpec\nid: s\nbars: x\ntempo: 1\nrelated: nope\n')).toEqual(['3:7', '4:1', '5:10'])
  })

  it('refuses a second document', () => {
    expect(reasons('class: ExerciseSpec\nid: a\n---\nclass: ExerciseSpec\nid: b\n')).toContain('un solo documento')
  })
})

describe('yaml syntax: files', () => {
  it('writes a header and reads it back', () => {
    const text = toYamlFile({ name: 'giulia.intent', metamodel: EXERCISE, role: 'intent', roots: intent }, metamodels)
    expect(text.startsWith(`metamodel: ${EXERCISE}\nname: giulia.intent\nrole: intent\n---\nclass: ExerciseSpec\n`)).toBe(true)
    expect(fromYamlFile(text, metamodels)).toEqual({ ok: true, metamodel: EXERCISE, name: 'giulia.intent', role: 'intent', roots: intent })
  })

  it('finds the metamodel from the class of the root when there is no header', () => {
    const result = fromYamlFile(toYaml(learner, metamodels, PROFILE), metamodels)
    expect(result).toEqual({ ok: true, metamodel: PROFILE, name: undefined, role: undefined, roots: learner })
  })

  it('asks for the header when the metamodel cannot be told', () => {
    const result = fromYamlFile('id: x\n', metamodels)
    expect(!result.ok && result.problems[0].reason).toContain('metamodel')
  })

  it('refuses a metamodel that is not loaded', () => {
    const result = fromYamlFile('metamodel: http://music/unknown\n---\nclass: Learner\nid: x\n', metamodels)
    expect(!result.ok && result.problems[0].reason).toContain('non è tra quelli caricati')
  })

  it('reports the problems of the model with the lines of the file', () => {
    const result = fromYamlFile(`metamodel: ${EXERCISE}\nname: x\n---\nclass: ExerciseSpec\nid: s\nbars: x\n`, metamodels)
    expect(!result.ok && result.problems.map((p) => p.line)).toEqual([6])
  })
})
