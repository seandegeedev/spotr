import type { CheckIn } from '../../shared/types/check-in'
import type { Suggestion } from '../../shared/types/suggestions'
import { muscleName } from '../../shared/utils/muscles'
import { bestSet, RULES, type analyse, type Session } from './progress'

/** When each suggestion appears. Change these to tune the advice. */
export const SUGGESTION_RULES = {
  /** Without a rep range in the routine, sessions needed to learn the usual top. */
  minSessionsForUsualReps: 3,
  /** Don't add weight when the last set was harder than this. */
  maxRpeToAddWeight: 9,
  /** A step up in weight larger than this share isn't suggested. */
  maxWeightStep: 0.15,
  /** Average RPE below this leaves room to push harder. */
  easyRpe: 7.5,
  /** Average RPE from which sets count as hard. */
  hardRpe: 8,
  /** Above this many weekly sets, more sets bring little. */
  highWeeklySets: 20,
  recentSessions: 3,
  /** Days of check-ins that say how recovery is going. */
  recoveryDays: 14,
  shortSleepHours: 6.5,
  /** Days a muscle must be at least moderately sore to count as lasting. */
  soreDays: 3,
  /** Exercises that must be declining before suggesting a deload. */
  decliningForDeload: 3,
  painDays: 2,
  painWindowDays: 28,
  /** Places later in the workout that make a comparison unfair. */
  laterBy: 3,
}

type Progress = ReturnType<typeof analyse>
type Exercise = Progress['exercises'][number]
export interface RepRange { templateId: string, repsTo: number }

export interface SuggestionInput {
  progress: Progress
  checkIns: CheckIn[]
  /** Tops of the rep ranges in the user's routines. */
  repRanges: RepRange[]
}

const DAY_MS = 86_400_000
const daysBetween = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / DAY_MS
const mean = (values: number[]) => values.reduce((sum, v) => sum + v, 0) / values.length
const round = (value: number) => Math.round(value * 100) / 100
const evidence = (exercise: Exercise, sessions: Session[]) =>
  [...sessions].reverse().map(s => ({ exercise: exercise.summary.title, date: s.day, sets: s.sets }))
const linkTo = (exercise: Exercise) => `/exercises/${encodeURIComponent(exercise.summary.id)}`

function averageRpe(sessions: Session[]): number | null {
  const values = sessions.flatMap(s => s.sets.flatMap(set => set.rpe === null ? [] : [set.rpe]))
  const total = sessions.reduce((sum, s) => sum + s.sets.length, 0)
  return values.length && values.length * 2 >= total ? mean(values) : null
}

/** The rep count that sessions usually top out at, for exercises without a rep range. */
function usualTop(sessions: Session[]): number | null {
  if (sessions.length < SUGGESTION_RULES.minSessionsForUsualReps) return null
  const counts = new Map<number, number>()
  for (const session of sessions) {
    const top = Math.max(...session.sets.map(set => set.reps ?? 0))
    counts.set(top, (counts.get(top) ?? 0) + 1)
  }
  const [reps] = [...counts].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]!
  return reps || null
}

/**
 * The next weight to try: one the user has used before on this setup, or else
 * one step further, where a step is the smallest they have made near this weight.
 */
export function nextWeight(current: number, used: number[], assisted: boolean): number | null {
  const direction = assisted ? -1 : 1
  const weights = [...new Set(used)].sort((a, b) => a - b)
  const known = weights.filter(w => (w - current) * direction > 0)
    .sort((a, b) => (a - b) * direction)[0]
  const steps = weights.slice(1).map((w, i) => w - weights[i]!)
    .filter((_, i) => assisted || Math.abs(weights[i + 1]! - current) <= current * 0.3)
  const step = steps.length ? current + direction * Math.min(...steps) : undefined
  const allowed = assisted ? Infinity : current * SUGGESTION_RULES.maxWeightStep
  const next = [known, step].find(w => w !== undefined && w >= 0 && Math.abs(w - current) <= allowed)
  return next === undefined ? null : round(next)
}

export function suggest({ progress, checkIns, repRanges }: SuggestionInput): Suggestion[] {
  const { today } = progress
  const active = progress.exercises.filter(e => e.summary.trend.reason !== 'not-recent')
  const ranges = new Map(repRanges.map(r => [r.templateId, r.repsTo]))
  const within = (days: number) => checkIns.filter(c => c.date <= today && daysBetween(c.date, today) < days)
  const results: Suggestion[] = []
  /** Muscles that already get a change this week. One change at a time shows what worked. */
  const changing = new Set<string>()

  // Pain comes first, and stops any advice to do more of the same exercise.
  const painful = new Set<string>()
  for (const exercise of active) {
    const days = within(SUGGESTION_RULES.painWindowDays).filter(c => c.pains.some(p => p.exerciseId === exercise.summary.id))
    if (!days.length) continue
    painful.add(exercise.summary.id)
    const severe = days.some(c => c.pains.some(p => p.exerciseId === exercise.summary.id && p.severity === 3))
    if (days.length < SUGGESTION_RULES.painDays && !severe) continue
    const dates = new Set(days.map(c => c.date))
    results.push({
      key: `pain:${exercise.summary.id}`,
      kind: 'pain',
      title: `Swap ${exercise.summary.title}, or change its setup`,
      reason: `${severe ? 'It hurt badly' : `It hurt on ${days.length} days`} in the last 4 weeks. Don't add weight to it, and get the pain checked if it doesn't settle.`,
      link: linkTo(exercise),
      evidence: evidence(exercise, exercise.sessions.filter(s => dates.has(s.day))),
    })
  }

  const recovery = recoveryOf(within(SUGGESTION_RULES.recoveryDays))
  const declining = active.filter(e => e.summary.trend.status === 'declining')
  if (declining.length >= SUGGESTION_RULES.decliningForDeload && recovery.problem) {
    results.push({
      key: 'deload',
      kind: 'deload',
      title: 'Take an easier week',
      reason: `${declining.length} exercises are declining and ${recovery.problem}. Do about half the sets for a week, then build up again.`,
      link: '/exercises',
      evidence: declining.flatMap(e => evidence(e, e.sameSetup.slice(-1))),
    })
    // Every other suggestion asks for more work.
    return results
  }

  for (const exercise of active) {
    if (painful.has(exercise.summary.id)) continue
    const found = addWeight(exercise, ranges.get(exercise.summary.id)) ?? holdJudgement(exercise) ?? pushHarder(exercise)
    if (!found) continue
    results.push(found)
    if (found.kind !== 'hold') changing.add(exercise.summary.primaryMuscle)
  }

  for (const muscle of progress.muscles()) {
    const main = active.filter(e => e.summary.primaryMuscle === muscle.muscle && e.summary.trend.changePercent !== null)
    if (muscle.status !== 'flat' || !main.length) continue
    const recent = main.flatMap(e => e.sameSetup.slice(-SUGGESTION_RULES.recentSessions))
    const rpe = averageRpe(recent)
    if (rpe === null || rpe < SUGGESTION_RULES.hardRpe) continue
    const name = muscleName(muscle.muscle)
    const shared = {
      link: `/muscles/${muscle.muscle}`,
      evidence: main.flatMap(e => evidence(e, e.sameSetup.slice(-1))),
    }
    const sets = `${muscle.setsPerWeek} sets a week at an average RPE of ${rpe.toFixed(1)}`
    if (muscle.setsPerWeek >= SUGGESTION_RULES.highWeeklySets) {
      results.push({
        ...shared,
        key: `volume:${muscle.muscle}`,
        kind: 'volume',
        title: `Don't add more ${name.toLowerCase()} sets`,
        reason: `Strength is flat on ${sets}. Each extra set brings less from here, so look at sleep, food and exercise choice first.`,
      })
    }
    else if (!changing.has(muscle.muscle) && !recovery.problem && !recovery.sore.has(muscle.muscle)) {
      results.push({
        ...shared,
        key: `sets:${muscle.muscle}`,
        kind: 'sets',
        title: `Add 2 weekly sets for ${name.toLowerCase()}`,
        reason: `Strength is flat on ${sets}, so effort isn't what's missing.${recovery.known ? '' : ' There are no check-ins to show how you recover, so go back if soreness lasts.'}`,
      })
    }
  }

  const order: Suggestion['kind'][] = ['pain', 'deload', 'weight', 'sets', 'volume', 'effort', 'hold']
  return results.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind))
}

function recoveryOf(days: CheckIn[]) {
  const sleep = days.flatMap(c => c.sleepHours === null ? [] : [c.sleepHours])
  const soreDays = new Map<string, number>()
  for (const { soreness } of days) {
    for (const [muscle, severity] of Object.entries(soreness)) {
      if (severity >= 2) soreDays.set(muscle, (soreDays.get(muscle) ?? 0) + 1)
    }
  }
  const sore = new Set([...soreDays].filter(([, count]) => count >= SUGGESTION_RULES.soreDays).map(([muscle]) => muscle))
  // One short night is not a pattern.
  const hours = sleep.length >= 3 ? mean(sleep) : null
  const problem = hours !== null && hours < SUGGESTION_RULES.shortSleepHours
    ? `you slept ${hours.toFixed(1)} hours on average`
    : sore.size ? `soreness is lasting in your ${[...sore].map(m => muscleName(m).toLowerCase()).join(' and ')}` : null
  return { known: days.length > 0, sore, problem }
}

/** A result that dropped because the exercise came later in the workout says little. */
function holdJudgement(exercise: Exercise): Suggestion | null {
  const sessions = exercise.sameSetup.slice(-RULES.trendSessions)
  const latest = sessions.at(-1)!
  const before = sessions.slice(0, -1)
  if (before.length < SUGGESTION_RULES.recentSessions) return null
  const orders = before.map(s => s.order).sort((a, b) => a - b)
  const usual = orders[Math.floor(orders.length / 2)]!
  if (latest.order - usual < SUGGESTION_RULES.laterBy) return null
  const [last, previous] = [latest, before.at(-1)!].map(s => bestSet(s, exercise.template.type, exercise.summary.trend.usesRpe)?.score)
  if (!last || !previous || last >= previous) return null
  return {
    key: `hold:${exercise.summary.id}:${latest.workoutId}`,
    kind: 'hold',
    title: `Don't judge ${exercise.summary.title} on the last session`,
    reason: `It was exercise ${latest.order} instead of the usual ${usual}, so a lower result is no surprise. Compare again when it's back in its usual place.`,
    link: linkTo(exercise),
    evidence: evidence(exercise, sessions.slice(-2)),
  }
}

function addWeight(exercise: Exercise, range: number | undefined): Suggestion | null {
  const { summary, template, sameSetup } = exercise
  if (summary.measure !== 'load') return null
  const latest = sameSetup.at(-1)!
  const { sets } = latest
  const weight = sets[0]!.weightKg
  if (!weight || sets.length < 2 || sets.some(set => set.weightKg !== weight)) return null
  if ((sets.at(-1)!.rpe ?? 0) > SUGGESTION_RULES.maxRpeToAddWeight) return null

  const since = (days: number) => sameSetup.filter(s => daysBetween(s.day, latest.day) <= days)
  const top = range ?? usualTop(since(RULES.trendDays))
  if (!top || sets.some(set => (set.reps ?? 0) < top)) return null

  const assisted = template.type === 'bodyweight_assisted'
  const used = since(RULES.bestWithinDays).flatMap(s => s.sets.flatMap(set => set.weightKg === null ? [] : [set.weightKg]))
  const next = nextWeight(weight, used, assisted)
  const goal = next === null
    ? assisted ? 'use one step less assistance' : 'go up one step in weight'
    : assisted ? `drop to ${next} kg of assistance` : `go up to ${next} kg`
  const target = range ? `the top of your rep range, ${top}` : `${top} reps, where you usually top out`
  return {
    key: `weight:${summary.id}:${next ?? `from-${weight}`}`,
    kind: 'weight',
    title: `${summary.title}: ${goal}`,
    reason: `All ${sets.length} sets at ${weight} kg reached ${target}.`,
    link: linkTo(exercise),
    evidence: evidence(exercise, [latest]),
  }
}

function pushHarder(exercise: Exercise): Suggestion | null {
  const { summary, sameSetup } = exercise
  if (summary.trend.status !== 'flat' || !summary.trend.usesRpe) return null
  const recent = sameSetup.slice(-SUGGESTION_RULES.recentSessions)
  const rpe = averageRpe(recent)
  if (rpe === null || rpe >= SUGGESTION_RULES.easyRpe) return null
  return {
    key: `effort:${summary.id}`,
    kind: 'effort',
    title: `${summary.title}: take the last set closer to failure`,
    reason: `It's flat, and your last ${recent.length} sessions averaged RPE ${rpe.toFixed(1)}. Try finishing at RPE 9 before adding sets.`,
    link: linkTo(exercise),
    evidence: evidence(exercise, recent),
  }
}

