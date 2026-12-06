/**
 * Domain wording for the generic editor: how each metamodel is called in the workspace and
 * which roles its models can play. Everything here is optional: an unknown metamodel falls
 * back to its package name and has no roles.
 */

export interface RoleOption {
  value: string
  label: string
  /** The role in a word or two, next to the name of a model in the workspace. */
  tag?: string
}

interface MetamodelWording {
  plural: string
  /** One model of this kind, where the kind is chosen. */
  singular: string
  /** The kind in a word, next to the name of a model in the workspace. */
  tag: string
  /** Label of the action that creates a model of this kind. */
  create: string
  roles?: RoleOption[]
}

const WORDING: Record<string, MetamodelWording> = {
  'http://music/profile': { plural: 'Learner profiles', singular: 'Learner profile', tag: 'profile', create: 'New profile' },
  'http://music/needs': {
    plural: 'Needs catalogs',
    singular: 'Needs catalog',
    tag: 'needs',
    create: 'New needs catalog',
  },
  'http://music/exercise': {
    plural: 'Exercises',
    singular: 'Exercise',
    tag: 'exercise',
    create: 'New exercise',
    roles: [
      { value: 'intent', label: 'Teaching intent', tag: 'intent' },
      { value: 'derived', label: 'Derived spec', tag: 'derived spec' },
    ],
  },
  'http://music/quality': {
    plural: 'Quality models',
    singular: 'Quality model',
    tag: 'quality',
    create: 'New quality model',
  },
  'http://music/weaving': {
    plural: 'Derivation traces',
    singular: 'Derivation trace',
    tag: 'trace',
    create: 'New derivation trace',
  },
}

const RULE_EXAMPLES: Record<string, string> = {
  'profile.evl': 'warn if the learner’s comfortable tempo is below 40 bpm',
  'needs.evl': 'warn if a need type has no description',
  'intent.evl': 'warn if the exercise has more than 16 bars',
  'quality.evl': 'warn if a quality model has no binding',
  'weaving.evl': 'warn if a link has no written rationale',
  'derive.etl': 'after the rules, if the specification has more than 12 bars reduce them to 12 and record the reason in the trace',
}

/** A request one could make to the rule assistant for a script, to show how to phrase it. */
export function ruleExample(script: string): string | undefined {
  return RULE_EXAMPLES[script]
}

export function wording(nsURI: string, fallbackName: string): MetamodelWording {
  return (
    WORDING[nsURI] ?? { plural: fallbackName, singular: fallbackName, tag: fallbackName, create: `New ${fallbackName} model` }
  )
}

/** What a model is, in a word or two: its role when it has one, else its kind. */
export function kindTag(nsURI: string, role: string | undefined, fallbackName: string): string {
  const words = wording(nsURI, fallbackName)
  const option = words.roles?.find((r) => r.value === role)
  return option?.tag ?? option?.label ?? role ?? words.tag
}

export function roleLabel(nsURI: string, role: string | undefined): string | undefined {
  if (!role) return undefined
  return WORDING[nsURI]?.roles?.find((r) => r.value === role)?.label ?? role
}

export function roleOptions(nsURI: string): RoleOption[] {
  return WORDING[nsURI]?.roles ?? []
}
