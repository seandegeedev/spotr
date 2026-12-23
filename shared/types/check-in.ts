/** 1 is mild, 2 is moderate and 3 is severe. */
export type Severity = 1 | 2 | 3
export type Temperature = 'cold' | 'comfortable' | 'hot'

export interface Pain {
  area: string
  side: 'left' | 'right' | 'both' | null
  severity: Severity
  /** The exercise that hurt, if it was one in particular. */
  exerciseId: string | null
}

export interface CheckIn {
  /** The user's local day, as YYYY-MM-DD. */
  date: string
  sleepHours: number | null
  sleepQuality: number | null
  energy: number | null
  /** Samsung Health's own scores, from 0 to 100. */
  sleepScore: number | null
  energyScore: number | null
  temperature: Temperature | null
  soreness: Record<string, Severity>
  pains: Pain[]
  notes: string | null
}

export interface Setup {
  id: string
  machine: string
  attachment: string
  grip: string
  seat: string
}

/**
 * Which sessions a setup covers: every session, this one and later ones, this
 * one alone, or no change of sessions but a correction of the setup's details.
 */
export type SetupScope = 'all' | 'onward' | 'once' | 'correct'

export interface DayExercise {
  id: string
  title: string
  workoutId: string
  order: number
  setup: Setup | null
  setups: Setup[]
}

export interface CheckInDay {
  checkIn: CheckIn | null
  /** From the latest earlier check-in, as a starting point. */
  usualSleepHours: number | null
  exercises: DayExercise[]
  recentExercises: { id: string, title: string }[]
}
