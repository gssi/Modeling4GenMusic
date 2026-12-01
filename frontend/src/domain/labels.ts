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
  'http://music/profile': { plural: 'Profili degli allievi', singular: 'Profilo dell’allievo', tag: 'profilo', create: 'Nuovo profilo' },
  'http://music/needs': {
    plural: 'Cataloghi dei bisogni',
    singular: 'Catalogo dei bisogni',
    tag: 'bisogni',
    create: 'Nuovo catalogo dei bisogni',
  },
  'http://music/exercise': {
    plural: 'Esercizi',
    singular: 'Esercizio',
    tag: 'esercizio',
    create: 'Nuovo esercizio',
    roles: [
      { value: 'intent', label: 'Intento didattico', tag: 'intento' },
      { value: 'derived', label: 'Spec derivata', tag: 'spec derivata' },
    ],
  },
  'http://music/quality': {
    plural: 'Modelli di qualità',
    singular: 'Modello di qualità',
    tag: 'qualità',
    create: 'Nuovo modello di qualità',
  },
  'http://music/weaving': {
    plural: 'Tracce di derivazione',
    singular: 'Traccia di derivazione',
    tag: 'traccia',
    create: 'Nuova traccia di derivazione',
  },
}

const RULE_EXAMPLES: Record<string, string> = {
  'profile.evl': 'avvisa se il tempo comodo dell’allievo è sotto i 40 bpm',
  'needs.evl': 'avvisa se un tipo di bisogno non ha una descrizione',
  'intent.evl': 'avvisa se l’esercizio ha più di 16 battute',
  'quality.evl': 'avvisa se un modello di qualità non ha nessun binding',
  'weaving.evl': 'avvisa se un link non ha una motivazione scritta',
  'derive.etl': 'dopo le regole, se la specifica ha più di 12 battute riducile a 12 e registra il motivo nella traccia',
}

/** A request one could make to the rule assistant for a script, to show how to phrase it. */
export function ruleExample(script: string): string | undefined {
  return RULE_EXAMPLES[script]
}

export function wording(nsURI: string, fallbackName: string): MetamodelWording {
  return (
    WORDING[nsURI] ?? { plural: fallbackName, singular: fallbackName, tag: fallbackName, create: `Nuovo modello ${fallbackName}` }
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
