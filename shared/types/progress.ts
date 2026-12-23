import type { CheckIn, Setup } from './check-in'

/** How an exercise is measured. */
export type Measure = 'load' | 'reps' | 'time'

/** `mixed` means sessions went up and down too much to call. `unclear` means there is nothing to judge. */
export type TrendStatus = 'improving' | 'flat' | 'declining' | 'mixed' | 'unclear'

export interface SetView {
  type: string
  weightKg: number | null
  reps: number | null
  rpe: number | null
  durationSeconds: number | null
}

export interface TrendPoint { date: string, set: SetView }

export interface Trend {
  status: TrendStatus
  /** Change across the compared sessions, in percent. Null when unclear. */
  changePercent: number | null
  /** Comparable sessions used. `from` is the oldest of them and `to` the newest. */
  sessions: number
  from: TrendPoint | null
  to: TrendPoint | null
  /** False when RPE was missing, so effort could not be taken into account. */
  usesRpe: boolean
  /**
   * The best of the last two sessions against the best before them. This tells
   * new progress apart from getting back to an old level after a break.
   */
  versusBest: { percent: number, date: string, set: SetView } | null
  /** Why there is no verdict. */
  reason: 'not-measured' | 'no-bodyweight' | 'too-few' | 'new-setup' | 'not-recent' | null
}

export interface ExerciseSummary {
  id: string
  title: string
  measure: Measure | null
  primaryMuscle: string
  secondaryMuscles: string[]
  lastTrained: string
  sessionCount: number
  trend: Trend
}

export interface WeekSets { week: string, sets: number }

export interface MuscleSummary {
  muscle: string
  /** Average of the exercises that train it as the main muscle, weighted by recent sets. */
  status: TrendStatus
  changePercent: number | null
  counts: Record<TrendStatus, number>
  setsThisWeek: number
  /** Average over the last four full weeks. */
  setsPerWeek: number
  weeks: WeekSets[]
}

export interface BodyEntry {
  date: string
  weightKg: number | null
  fatPercent: number | null
  leanMassKg: number | null
  tape: Record<string, number>
}

export interface Overview {
  exercises: ExerciseSummary[]
  muscles: MuscleSummary[]
  workoutsThisWeek: number
  setsThisWeek: number
  setsPerWeek: number
  latestBodyweight: { date: string, weightKg: number } | null
}

export interface SessionView {
  workoutId: string
  workoutTitle: string
  date: string
  /** 1 for the first exercise of the workout. */
  order: number
  notes: string | null
  sets: SetView[]
  /** Best set as load-equivalent kg, reps or seconds. Null when it can't be scored. */
  score: number | null
  ratedScore: boolean
  bestSet: SetView | null
  estimatedMaxKg: number | null
  compared: boolean
  setupId: string | null
  checkIn: CheckIn | null
}

export interface ExerciseDetail extends ExerciseSummary {
  hevyMuscles: { primary: string, secondary: string[] }
  musclesEdited: boolean
  setups: Setup[]
  /** The setup of the latest session, which the trend is about. */
  currentSetupId: string | null
  sessions: SessionView[]
}

export interface MuscleDetail extends MuscleSummary {
  exercises: (ExerciseSummary & { role: 'primary' | 'secondary', setsPerWeek: number })[]
}

export interface SyncStatus {
  imported: boolean
  lastSuccessAt: string | null
  lastError: string | null
  webhook: 'waiting' | 'working' | 'missed'
}
