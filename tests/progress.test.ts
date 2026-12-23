import { describe, expect, it } from 'vitest'
import { analyse, scoreSet, weekOf, type LoggedSet, type Template, type TrainingData } from '../server/lib/progress'

const NOW = new Date('2026-06-17T12:00:00Z') // a Wednesday
const press: Template = { id: 'press', title: 'Press', type: 'weight_reps', primaryMuscle: 'chest', secondaryMuscles: ['triceps'] }

type Quick = [weight: number | null, reps: number, rpe: number | null]
function session(daysAgo: number, sets: Quick[], over: Partial<LoggedSet> = {}): LoggedSet[] {
  const startTime = new Date(NOW.getTime() - daysAgo * 86_400_000)
  return sets.map(([weightKg, reps, rpe]) => ({
    workoutId: `w${daysAgo}`, workoutTitle: 'Push', startTime, exercisePosition: 0, templateId: 'press', notes: null,
    type: 'normal', weightKg, reps, rpe, durationSeconds: null, ...over,
  }))
}
const run = (sets: LoggedSet[], over: Partial<TrainingData> = {}) =>
  analyse({ sets, templates: [press], settings: [], bodyweights: [], checkIns: [], setups: [], setupUses: [], timezone: 'UTC', now: NOW, ...over })
const trend = (sets: LoggedSet[], over: Partial<TrainingData> = {}) => run(sets, over).exercise('press')!.trend

describe('scoreSet', () => {
  const set = (weightKg: number, reps: number, rpe: number | null) => ({ type: 'normal', weightKg, reps, rpe, durationSeconds: null })

  it('differs by exactly the weight at equal reps and RPE', () => {
    expect(scoreSet(set(110, 15, 8), 'weight_reps', null, true)! / scoreSet(set(100, 15, 8), 'weight_reps', null, true)!).toBeCloseTo(1.1)
  })
  it('counts the same work at lower effort as better', () => {
    expect(scoreSet(set(100, 10, 7), 'weight_reps', null, true)).toBeGreaterThan(scoreSet(set(100, 10, 9), 'weight_reps', null, true)!)
  })
  it('treats less assistance as more load', () => {
    expect(scoreSet(set(5, 10, 8), 'bodyweight_assisted', 80, true)).toBeGreaterThan(scoreSet(set(15, 10, 8), 'bodyweight_assisted', 80, true)!)
    expect(scoreSet(set(5, 10, 8), 'bodyweight_assisted', null, true)).toBeNull()
  })
})

describe('trend', () => {
  it('reports the size of an improvement', () => {
    const result = trend([...session(9, [[100, 10, 8]]), ...session(6, [[105, 10, 8]]), ...session(3, [[110, 10, 8]])])
    expect(result).toMatchObject({ status: 'improving', changePercent: 10, sessions: 3, usesRpe: true })
  })
  it('sees more effort for the same work as a decline', () => {
    expect(trend([...session(9, [[100, 10, 6]]), ...session(6, [[100, 10, 7.5]]), ...session(3, [[100, 10, 9]])]).status).toBe('declining')
  })
  it('sees slow gains when training twice a week', () => {
    // 1 kg a week, which is under 2% across six sessions.
    const sets = Array.from({ length: 14 }, (_, i) => session(45 - i * 3, [[150 + Math.floor(i / 2), 10, 8]])).flat()
    expect(trend(sets).status).toBe('improving')
  })
  it('is not decided by one bad day', () => {
    const weights = [100, 102.5, 60, 105, 107.5, 110]
    expect(trend(weights.flatMap((w, i) => session(20 - i * 3, [[w, 10, 8]]))).status).toBe('improving')
  })
  it('calls back-and-forth sessions mixed', () => {
    const weights = [100, 112, 99, 113, 104, 106]
    expect(trend(weights.flatMap((w, i) => session(20 - i * 3, [[w, 10, 8]]))).status).toBe('mixed')
  })
  it('leaves out sessions in a different rep range', () => {
    const result = trend([
      ...session(12, [[140, 4, 8]]), ...session(9, [[100, 12, 8]]), ...session(6, [[100, 12, 8]]), ...session(3, [[100, 12, 8]]),
    ])
    expect(result).toMatchObject({ status: 'flat', sessions: 3 })
  })
  it('does not mix sessions with and without RPE', () => {
    const result = trend([
      ...session(12, [[100, 10, null]]), ...session(9, [[100, 10, 6]]), ...session(6, [[100, 10, 6]]), ...session(3, [[100, 10, 6]]),
    ])
    expect(result).toMatchObject({ status: 'flat', sessions: 3, usesRpe: true })
  })
  it('falls back to weight and reps when RPE is missing', () => {
    const result = trend([...session(9, [[100, 10, null]]), ...session(6, [[105, 10, null]]), ...session(3, [[110, 10, 8]])])
    expect(result).toMatchObject({ status: 'improving', changePercent: 10, usesRpe: false })
  })
  it('gives no verdict on too little or old data', () => {
    expect(trend([...session(6, [[100, 10, 8]]), ...session(3, [[100, 10, 8]])]).reason).toBe('too-few')
    expect(trend([60, 57, 54].flatMap(d => session(d, [[100, 10, 8]]))).reason).toBe('not-recent')
  })
  it('separates regaining from a new best', () => {
    const result = trend([
      ...session(100, [[120, 10, 8]]), ...session(9, [[100, 10, 8]]), ...session(6, [[105, 10, 8]]), ...session(3, [[108, 10, 8]]),
    ])
    expect(result.status).toBe('improving')
    expect(result.versusBest).toMatchObject({ percent: -10, set: { weightKg: 120 } })
  })
})

describe('setups', () => {
  const setup = (id: string) => ({ id, templateId: 'press', machine: id, attachment: '', grip: '', seat: '' })
  const at = (daysAgo: number) => new Date(NOW.getTime() - daysAgo * 86_400_000)
  const sets = [12, 9, 6, 3].flatMap((d, i) => session(d, [[100 + i * 5, 10, 8]]))
  const from = (daysAgo: number, setupId: string, carries = true) =>
    ({ templateId: 'press', workoutId: `w${daysAgo}`, setupId, appliesFrom: at(daysAgo), carries })

  it('judges a new machine on its own sessions, and still counts all sets', () => {
    const over = { setups: [setup('a'), setup('b')], setupUses: [from(12, 'a'), from(3, 'b')] }
    expect(trend(sets, over)).toMatchObject({ status: 'unclear', reason: 'new-setup' })
    expect(run(sets, over).overview().muscles.find(m => m.muscle === 'chest')!.weeks.reduce((sum, w) => sum + w.sets, 0)).toBe(4)
  })
  it('returns to the usual setup after a one-off', () => {
    const over = { setups: [setup('a'), setup('b')], setupUses: [from(12, 'a'), from(6, 'b', false)] }
    expect(run(sets, over).exercise('press')!.sessions.map(s => s.setupId)).toEqual(['a', 'b', 'a', 'a'])
    expect(trend(sets, over)).toMatchObject({ status: 'improving', sessions: 3 })
  })
})

describe('weekly sets', () => {
  it('starts weeks on Monday', () => {
    expect(weekOf('2026-06-15')).toBe('2026-06-15')
    expect(weekOf('2026-06-21')).toBe('2026-06-15')
  })
  it('counts half for secondary muscles and averages full weeks only', () => {
    const sets = [...session(9, Array(8).fill([100, 10, 8])), ...session(1, Array(4).fill([100, 10, 8]))]
    const { muscles, setsThisWeek } = run(sets).overview()
    expect(setsThisWeek).toBe(4)
    expect(muscles.find(m => m.muscle === 'chest')).toMatchObject({ setsThisWeek: 4, setsPerWeek: 2 })
    expect(muscles.find(m => m.muscle === 'triceps')).toMatchObject({ setsThisWeek: 2, setsPerWeek: 1 })
  })
  it('uses the corrected muscles', () => {
    const settings = [{ templateId: 'press', primaryMuscle: 'shoulders', secondaryMuscles: [] }]
    expect(run(session(1, [[100, 10, 8]]), { settings }).overview().muscles.map(m => m.muscle)).toEqual(['shoulders'])
  })
  it('puts a late session in the day and week where the user is', () => {
    // 03:00 UTC on Monday is still Sunday evening in Los Angeles.
    const sets = session(0, [[100, 10, 8]], { startTime: new Date('2026-06-15T03:00:00Z') })
    expect(run(sets).overview().setsThisWeek).toBe(1)
    const local = run(sets, { timezone: 'America/Los_Angeles' })
    expect(local.overview().setsThisWeek).toBe(0)
    expect(local.exercise('press')!.lastTrained).toBe('2026-06-14')
  })
})
