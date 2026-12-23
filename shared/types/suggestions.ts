import type { SetView } from './progress'

export type SuggestionKind = 'pain' | 'deload' | 'weight' | 'effort' | 'sets' | 'volume' | 'hold'

export interface Suggestion {
  /** The same advice about the same thing always has the same key. */
  key: string
  kind: SuggestionKind
  title: string
  reason: string
  link: string
  /** The sessions it is based on. */
  evidence: { exercise: string, date: string, sets: SetView[] }[]
}

export interface SuggestionDecision {
  suggestion: Suggestion
  decidedAt: string
}

export interface Suggestions {
  open: Suggestion[]
  accepted: SuggestionDecision[]
}
