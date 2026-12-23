import type {
  ExerciseDetail, ExerciseSummary, Measure, MuscleDetail, MuscleSummary, Overview,
  SessionView, SetView, Trend, TrendStatus,
} from '../../shared/types/progress'
import type { CheckIn, DayExercise, Setup } from '../../shared/types/check-in'
import { setupOf, type SetupUse } from './setups'

/** The numbers behind every verdict. Change them here to tune Spotr. */
export const RULES = {
  /** Compare the sessions of this many days, ending with the latest. Slow gains don't show in less. */
  trendDays: 42,
  /** Look further back if those days hold fewer sessions than this. */
  trendSessions: 6,
  /** Fewer than this gives no verdict. */
  minSessions: 3,
  /** Only compare sessions whose best sets are this close in reps to failure. */
  maxRepGap: 5,
  /** Ignore sessions this long before the latest one. */
  maxTrendDays: 84,
  /** An exercise not done for this long gets no verdict. */
  staleAfterDays: 28,
  /** The current level is the best of this many latest sessions, so one bad day doesn't hide a best. */
  currentSessions: 2,
  /** Look this far back for an earlier best. Older ones may be another machine. */
  bestWithinDays: 182,
  /** Smaller changes than this are treated as flat. About one rep. */
  flatPercent: 2,
  /** Share of session pairs that must agree on the direction, from 0 to 1. */
  minAgreement: 0.4,
  /** Estimated one-rep max is only shown up to this many reps. */
  maxRepsForEstimate: 12,
  secondarySetWeight: 0.5,
  weeksShown: 12,
  averageWeeks: 4,
}

const DAY_MS = 24 * 60 * 60 * 1000

export interface LoggedSet extends SetView {
  workoutId: string
  workoutTitle: string
  startTime: Date
  exercisePosition: number
  templateId: string
  notes: string | null
}
export interface Template {
  id: string
  title: string
  type: string
  primaryMuscle: string
  secondaryMuscles: string[]
}
export interface MuscleSetting { templateId: string, primaryMuscle: string, secondaryMuscles: string[] }
export interface Weighing { date: string, weightKg: number }

export interface TrainingData {
  /** Working sets only, oldest first. */
  sets: LoggedSet[]
  templates: Template[]
  settings: MuscleSetting[]
  bodyweights: Weighing[]
  checkIns: CheckIn[]
  setups: (Setup & { templateId: string })[]
  setupUses: SetupUse[]
  timezone: string
  now: Date
}

const MEASURES: Record<string, Measure> = {
  weight_reps: 'load',
  bodyweight_weighted: 'load',
  bodyweight_assisted: 'load',
  reps_only: 'reps',
  duration: 'time',
}
const CARDIO_TYPES = new Set(['distance_duration', 'steps_duration', 'floors_duration'])
const NOT_A_MUSCLE = new Set(['cardio', 'full_body', 'other'])

/** The calendar day in the user's own time zone, as YYYY-MM-DD. */
export function dayFormatter(timezone: string) {
  const format = new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' })
  return (date: Date) => format.format(date)
}

/** The Monday of the week that a YYYY-MM-DD day falls in. */
export function weekOf(day: string): string {
  const date = new Date(`${day}T00:00:00Z`)
  return addDays(day, -((date.getUTCDay() + 6) % 7))
}

function addDays(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10)
}

const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2
}
const round1 = (value: number) => Math.round(value * 10) / 10

/** Bodyweight on a day: the latest weigh-in up to then, or else the first one after. */
function bodyweightOn(bodyweights: Weighing[], day: string): number | null {
  let result: number | null = bodyweights[0]?.weightKg ?? null
  for (const entry of bodyweights) {
    if (entry.date > day) break
    result = entry.weightKg
  }
  return result
}

function loadOf(set: SetView, type: string, bodyweight: number | null): number | null {
  if (type === 'weight_reps') return set.weightKg
  if (bodyweight === null) return null
  return type === 'bodyweight_assisted' ? bodyweight - (set.weightKg ?? 0) : bodyweight + (set.weightKg ?? 0)
}

/**
 * Turns a set into one number that rises with more weight, more reps, or the
 * same work at a lower RPE. For weights it is weight × (1 + reps to failure ÷ 30).
 * Two sets with equal reps and RPE differ by exactly their difference in
 * weight, so the formula only matters for the few reps that sessions differ by.
 */
export function scoreSet(set: SetView, type: string, bodyweight: number | null, useRpe: boolean): number | null {
  const measure = MEASURES[type]
  if (measure === 'time') return set.durationSeconds || null
  if (!measure || !set.reps) return null
  const toFailure = repsToFailure(set, useRpe)
  if (measure === 'reps') return toFailure
  const load = loadOf(set, type, bodyweight)
  return load !== null && load > 0 ? load * (1 + toFailure / 30) : null
}

const repsToFailure = (set: SetView, useRpe: boolean) => (set.reps ?? 0) + (useRpe && set.rpe !== null ? 10 - set.rpe : 0)

export interface Session {
  workoutId: string
  workoutTitle: string
  startTime: Date
  day: string
  order: number
  notes: string | null
  sets: SetView[]
  bodyweight: number | null
  setupId: string | null
}

interface Best { set: SetView, score: number }

export function bestSet(session: Session, type: string, useRpe: boolean): Best | null {
  let best: Best | null = null
  for (const set of session.sets) {
    // Where effort counts, a set without RPE can't be compared.
    if (useRpe && MEASURES[type] !== 'time' && set.rpe === null) continue
    const score = scoreSet(set, type, session.bodyweight, useRpe)
    if (score !== null && (!best || score > best.score)) best = { set, score }
  }
  return best
}

/** Half or more of the sets have an RPE. */
const isRated = (session: Session) => session.sets.filter(set => set.rpe !== null).length * 2 >= session.sets.length

export function trendOf(sessions: Session[], type: string, now: Date): { trend: Trend, compared: Set<string> } {
  const none = (reason: Trend['reason'], count = 0) => ({
    trend: { status: 'unclear', changePercent: null, sessions: count, from: null, to: null, usesRpe: false, versusBest: null, reason } satisfies Trend,
    compared: new Set<string>(),
  })
  const newest = sessions.at(-1)
  if (!newest || now.getTime() - newest.startTime.getTime() > RULES.staleAfterDays * DAY_MS) return none('not-recent')
  const measure = MEASURES[type]
  if (!measure) return none('not-measured')
  if (type.startsWith('bodyweight_') && sessions.every(s => s.bodyweight === null)) return none('no-bodyweight')

  const compare = (useRpe: boolean) => {
    const picked: { session: Session, best: Best }[] = []
    for (let i = sessions.length - 1; i >= 0; i--) {
      const session = sessions[i]!
      const daysBefore = (newest.startTime.getTime() - session.startTime.getTime()) / DAY_MS
      if (daysBefore > RULES.maxTrendDays || (daysBefore > RULES.trendDays && picked.length >= RULES.trendSessions)) break
      if (useRpe && !isRated(session)) break
      const best = bestSet(session, type, useRpe)
      if (!best) continue
      const latest = picked[0]?.best.set
      if (latest && !similarReps(best.set, latest, type, useRpe)) continue
      picked.push({ session, best })
    }
    return picked.reverse()
  }

  // Prefer comparing at equal effort. Fall back to weight and reps alone.
  let usesRpe = measure !== 'time'
  let picked = compare(usesRpe)
  if (usesRpe && picked.length < RULES.minSessions) {
    const plain = compare(false)
    if (plain.length > picked.length) {
      picked = plain
      usesRpe = false
    }
  }
  const compared = new Set(picked.map(p => p.session.workoutId))
  if (picked.length < RULES.minSessions) return none('too-few', picked.length)

  // Theil–Sen: the median slope between all pairs, so one odd day can't decide it.
  const points = picked.map(p => ({ x: p.session.startTime.getTime() / DAY_MS, y: p.best.score }))
  const slopes: number[] = []
  let agreement = 0
  for (let i = 0; i < points.length; i++) {
    for (let j = i + 1; j < points.length; j++) {
      const dx = points[j]!.x - points[i]!.x
      if (dx <= 0) continue
      slopes.push((points[j]!.y - points[i]!.y) / dx)
      agreement += Math.sign(points[j]!.y - points[i]!.y)
    }
  }
  if (!slopes.length) return none('too-few', picked.length)
  const slope = median(slopes)
  const start = median(points.map(p => p.y - slope * (p.x - points[0]!.x)))
  const change = 100 * slope * (points.at(-1)!.x - points[0]!.x) / start
  const agrees = Math.abs(agreement) / slopes.length >= RULES.minAgreement && Math.sign(agreement) === Math.sign(change)
  const status = Math.abs(change) < RULES.flatPercent ? 'flat' : agrees ? direction(change) : 'mixed'
  const point = (p: typeof picked[number]) => ({ date: p.session.day, set: view(p.best.set) })
  return {
    trend: {
      status,
      changePercent: round1(change),
      sessions: picked.length,
      from: point(picked[0]!),
      to: point(picked.at(-1)!),
      usesRpe,
      versusBest: versusEarlierBest(sessions, picked, type, usesRpe),
      reason: null,
    },
    compared,
  }
}

function versusEarlierBest(sessions: Session[], picked: { session: Session, best: Best }[], type: string, usesRpe: boolean) {
  const newest = picked.at(-1)!.session
  const recent = picked.slice(-RULES.currentSessions)
  const top = recent.reduce((a, b) => b.best.score > a.best.score ? b : a).best
  let earlier: { session: Session, best: Best } | null = null
  for (const session of sessions) {
    if (session === recent[0]!.session) break
    if (newest.startTime.getTime() - session.startTime.getTime() > RULES.bestWithinDays * DAY_MS) continue
    if (usesRpe && !isRated(session)) continue
    const best = bestSet(session, type, usesRpe)
    if (!best || !similarReps(best.set, top.set, type, usesRpe)) continue
    if (!earlier || best.score > earlier.best.score) earlier = { session, best }
  }
  return earlier && {
    percent: round1(100 * (top.score / earlier.best.score - 1)),
    date: earlier.session.day,
    set: view(earlier.best.set),
  }
}

const direction = (change: number): TrendStatus => change > 0 ? 'improving' : 'declining'

/** Weights are only compared between sets of about the same length. */
const similarReps = (a: SetView, b: SetView, type: string, useRpe: boolean) =>
  MEASURES[type] !== 'load' || Math.abs(repsToFailure(a, useRpe) - repsToFailure(b, useRpe)) <= RULES.maxRepGap

const view = ({ type, weightKg, reps, rpe, durationSeconds }: SetView): SetView => ({ type, weightKg, reps, rpe, durationSeconds })

const plainSetup = ({ id, machine, attachment, grip, seat }: Setup): Setup => ({ id, machine, attachment, grip, seat })

/** Everything derived from the log, computed once per request. */
export function analyse(data: TrainingData) {
  const dayOf = dayFormatter(data.timezone)
  const today = dayOf(data.now)
  const thisWeek = weekOf(today)
  const templates = new Map(data.templates.map(t => [t.id, t]))
  const settings = new Map(data.settings.map(s => [s.templateId, s]))
  const checkIns = new Map(data.checkIns.map(c => [c.date, c]))
  const setups = new Map(data.setups.map(s => [s.id, s]))
  const usesByExercise = Map.groupBy(data.setupUses, use => use.templateId)

  const sessionsByExercise = new Map<string, Map<string, Session>>()
  for (const set of data.sets) {
    let sessions = sessionsByExercise.get(set.templateId)
    if (!sessions) sessionsByExercise.set(set.templateId, sessions = new Map())
    let session = sessions.get(set.workoutId)
    if (!session) {
      const day = dayOf(set.startTime)
      session = {
        workoutId: set.workoutId,
        workoutTitle: set.workoutTitle,
        startTime: set.startTime,
        day,
        order: set.exercisePosition + 1,
        notes: set.notes,
        sets: [],
        bodyweight: bodyweightOn(data.bodyweights, day),
        setupId: setupOf(set.workoutId, set.startTime, usesByExercise.get(set.templateId) ?? []),
      }
      sessions.set(set.workoutId, session)
    }
    session.sets.push(view(set))
  }

  const exercises = [...sessionsByExercise].flatMap(([id, byWorkout]) => {
    const template = templates.get(id)
    if (!template) return []
    const sessions = [...byWorkout.values()]
    // Another machine or attachment is another measurement, so judge the current one on its own.
    const setupId = sessions.at(-1)!.setupId
    const sameSetup = sessions.filter(session => session.setupId === setupId)
    const { trend, compared } = trendOf(sameSetup, template.type, data.now)
    if (trend.reason === 'too-few' && sameSetup.length < sessions.length) trend.reason = 'new-setup'
    const muscles = settings.get(id) ?? template
    const setsByWeek = new Map<string, number>()
    if (!CARDIO_TYPES.has(template.type)) {
      for (const session of sessions) {
        const week = weekOf(session.day)
        setsByWeek.set(week, (setsByWeek.get(week) ?? 0) + session.sets.length)
      }
    }
    const summary: ExerciseSummary = {
      id,
      title: template.title,
      measure: MEASURES[template.type] ?? null,
      primaryMuscle: muscles.primaryMuscle,
      secondaryMuscles: muscles.secondaryMuscles,
      lastTrained: sessions.at(-1)!.day,
      sessionCount: sessions.length,
      trend,
    }
    return [{ summary, template, sessions, sameSetup, compared, setsByWeek }]
  })
  type Exercise = typeof exercises[number]

  const weeks = Array.from({ length: RULES.weeksShown }, (_, i) => addDays(thisWeek, -7 * (RULES.weeksShown - 1 - i)))
  /** Full weeks only: a week in progress would always look low. */
  const averageOver = weeks.slice(-1 - RULES.averageWeeks, -1)
  const perWeek = (exercise: Exercise) =>
    averageOver.reduce((sum, week) => sum + (exercise.setsByWeek.get(week) ?? 0), 0) / RULES.averageWeeks

  const roleOf = (exercise: Exercise, muscle: string) =>
    exercise.summary.primaryMuscle === muscle
      ? 'primary' as const
      : exercise.summary.secondaryMuscles.includes(muscle) ? 'secondary' as const : null

  function muscleSummary(muscle: string): MuscleSummary {
    const counts: Record<TrendStatus, number> = { improving: 0, flat: 0, declining: 0, mixed: 0, unclear: 0 }
    const setsByWeek = new Map(weeks.map(week => [week, 0]))
    let weighted = 0
    let weight = 0
    for (const exercise of exercises) {
      const role = roleOf(exercise, muscle)
      if (!role) continue
      for (const week of weeks) {
        const credit = role === 'primary' ? 1 : RULES.secondarySetWeight
        setsByWeek.set(week, setsByWeek.get(week)! + credit * (exercise.setsByWeek.get(week) ?? 0))
      }
      if (role !== 'primary') continue
      const { trend } = exercise.summary
      if (trend.reason !== 'not-recent') counts[trend.status]++
      if (trend.changePercent !== null) {
        const share = perWeek(exercise) + (exercise.setsByWeek.get(thisWeek) ?? 0) / RULES.averageWeeks
        weighted += trend.changePercent * share
        weight += share
      }
    }
    const change = weight > 0 ? weighted / weight : null
    return {
      muscle,
      changePercent: change === null ? null : round1(change),
      status: change === null ? 'unclear' : Math.abs(change) < RULES.flatPercent ? 'flat' : direction(change),
      counts,
      setsThisWeek: setsByWeek.get(thisWeek)!,
      setsPerWeek: round1(averageOver.reduce((sum, week) => sum + setsByWeek.get(week)!, 0) / RULES.averageWeeks),
      weeks: weeks.map(week => ({ week, sets: setsByWeek.get(week)! })),
    }
  }

  function overview(): Overview {
    const muscles = new Set(exercises.flatMap(e => [e.summary.primaryMuscle, ...e.summary.secondaryMuscles]))
    const latest = data.bodyweights.at(-1)
    return {
      exercises: exercises.map(e => e.summary).sort((a, b) => b.lastTrained.localeCompare(a.lastTrained) || a.title.localeCompare(b.title)),
      muscles: [...muscles]
        .filter(muscle => !NOT_A_MUSCLE.has(muscle))
        .map(muscleSummary)
        .filter(m => m.weeks.some(w => w.sets > 0))
        .sort((a, b) => b.setsPerWeek - a.setsPerWeek || a.muscle.localeCompare(b.muscle)),
      workoutsThisWeek: new Set(data.sets.filter(s => weekOf(dayOf(s.startTime)) === thisWeek).map(s => s.workoutId)).size,
      setsThisWeek: exercises.reduce((sum, e) => sum + (e.setsByWeek.get(thisWeek) ?? 0), 0),
      setsPerWeek: Math.round(exercises.reduce((sum, e) => sum + perWeek(e), 0)),
      latestBodyweight: latest ? { date: latest.date, weightKg: latest.weightKg } : null,
    }
  }

  function exercise(id: string): ExerciseDetail | null {
    const found = exercises.find(e => e.summary.id === id)
    if (!found) return null
    const { template, sessions, compared, summary } = found
    return {
      ...summary,
      hevyMuscles: { primary: template.primaryMuscle, secondary: template.secondaryMuscles },
      musclesEdited: settings.has(id),
      setups: data.setups.filter(setup => setup.templateId === id).map(plainSetup),
      currentSetupId: sessions.at(-1)!.setupId,
      sessions: sessions.map((session): SessionView => {
        const rated = isRated(session)
        const best = bestSet(session, template.type, rated)
        const estimate = summary.measure === 'load' && best?.set.reps && best.set.reps <= RULES.maxRepsForEstimate
        return {
          workoutId: session.workoutId,
          workoutTitle: session.workoutTitle,
          date: session.day,
          order: session.order,
          notes: session.notes,
          sets: session.sets,
          score: best ? round1(best.score) : null,
          ratedScore: rated,
          bestSet: best?.set ?? null,
          estimatedMaxKg: estimate ? round1(best.score) : null,
          compared: compared.has(session.workoutId),
          setupId: session.setupId,
          checkIn: checkIns.get(session.day) ?? null,
        }
      }).reverse(),
    }
  }

  function muscle(name: string): MuscleDetail | null {
    if (NOT_A_MUSCLE.has(name)) return null
    const related = exercises.flatMap((e) => {
      const role = roleOf(e, name)
      return role ? [{ ...e.summary, role, setsPerWeek: round1(perWeek(e)) }] : []
    })
    if (!related.length) return null
    return {
      ...muscleSummary(name),
      exercises: related.sort((a, b) =>
        a.role.localeCompare(b.role) || b.setsPerWeek - a.setsPerWeek || b.lastTrained.localeCompare(a.lastTrained)),
    }
  }

  /** The exercises done on a day, in order, with the setup each one used. */
  function day(date: string): DayExercise[] {
    return exercises.flatMap(({ summary, sessions }) => sessions.filter(s => s.day === date).map(session => ({
      id: summary.id,
      title: summary.title,
      workoutId: session.workoutId,
      order: session.order,
      startTime: session.startTime.getTime(),
      setup: session.setupId ? plainSetup(setups.get(session.setupId)!) : null,
      setups: data.setups.filter(setup => setup.templateId === summary.id).map(plainSetup),
    }))).sort((a, b) => a.startTime - b.startTime || a.order - b.order)
      .map(({ startTime: _, ...exercise }) => exercise)
  }

  /** Exercises done lately, for saying which one hurt. */
  function recentExercises(date: string) {
    const from = addDays(date, -RULES.staleAfterDays)
    return exercises.filter(e => e.summary.lastTrained >= from)
      .map(({ summary: { id, title } }) => ({ id, title }))
      .sort((a, b) => a.title.localeCompare(b.title))
  }

  return { overview, exercise, muscle, day, recentExercises, exercises, muscles: () => overview().muscles, today }
}
