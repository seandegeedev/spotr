import { describe, expect, it } from 'vitest'
import type { CheckIn } from '../shared/types/check-in'
import { analyse, type LoggedSet, type Template } from '../server/lib/progress'
import { nextWeight, suggest } from '../server/lib/suggestions'

const NOW = new Date('2026-06-17T12:00:00Z')
const day = (daysAgo: number) => new Date(NOW.getTime() - daysAgo * 86_400_000)
const template = (id: string, primaryMuscle = 'chest'): Template => ({ id, title: id, type: 'weight_reps', primaryMuscle, secondaryMuscles: [] })

type Quick = [weight: number, reps: number, rpe: number | null]
const session = (daysAgo: number, sets: Quick[], templateId = 'Press', order = 1): LoggedSet[] => sets.map(([weightKg, reps, rpe]) => ({
  workoutId: `w${daysAgo}`, workoutTitle: '', startTime: day(daysAgo), exercisePosition: order - 1, templateId, notes: null,
  type: 'normal', weightKg, reps, rpe, durationSeconds: null,
}))
const checkIn = (daysAgo: number, over: Partial<CheckIn>): CheckIn => ({
  date: day(daysAgo).toISOString().slice(0, 10), sleepHours: null, sleepQuality: null, energy: null, sleepScore: null, energyScore: null, temperature: null, soreness: {}, pains: [], notes: null, ...over,
})
const pain = (severity: 1 | 2 | 3 = 1) => ({ pains: [{ area: 'shoulder', side: null, severity, exerciseId: 'Press' }] })

function run(sets: LoggedSet[], over: { checkIns?: CheckIn[], range?: number, templates?: Template[] } = {}) {
  const checkIns = over.checkIns ?? []
  const progress = analyse({
    sets: sets.sort((a, b) => a.startTime.getTime() - b.startTime.getTime()), templates: over.templates ?? [template('Press')], settings: [],
    bodyweights: [], checkIns, setups: [], setupUses: [], timezone: 'UTC', now: NOW,
  })
  return suggest({ progress, checkIns, repRanges: over.range ? [{ templateId: 'Press', repsTo: over.range }] : [] })
}
const kinds = (...args: Parameters<typeof run>) => run(...args).map(s => s.kind)

const steady = (sets: Quick[]) => [9, 6, 3].flatMap(d => session(d, sets))
const full: Quick[] = [[100, 12, 8], [100, 12, 8], [100, 12, 8.5]]

describe('adding weight', () => {
  it('waits for every set to reach the top of the rep range', () => {
    expect(run(steady(full), { range: 12 })[0]).toMatchObject({ kind: 'weight', reason: 'All 3 sets at 100 kg reached the top of your rep range, 12.' })
    expect(kinds(steady(full), { range: 15 })).not.toContain('weight')
    expect(kinds(steady([[100, 12, 8], [100, 12, 8], [100, 11, 9]]), { range: 12 })).not.toContain('weight')
  })
  it('uses the usual top without a rep range, once there are enough sessions', () => {
    const lighter = session(12, [[95, 12, 8], [95, 12, 8]])
    expect(run([...lighter, ...steady(full)])[0]!.title).toBe('Press: go up to 105 kg')
    expect(kinds([...session(6, full), ...session(3, full)])).toEqual([])
  })
  it('leaves the size open when no other weight was ever used', () => {
    expect(run(steady(full), { range: 12 }).map(s => s.title)).toEqual(['Press: go up one step in weight'])
  })
  it('does not when the last set was all out', () => {
    expect(kinds(steady([[100, 12, 8], [100, 12, 10]]), { range: 12 })).not.toContain('weight')
  })
})

describe('nextWeight', () => {
  it('prefers a weight used before, then the smallest step made', () => {
    expect(nextWeight(100, [95, 100, 102.5], false)).toBe(102.5)
    expect(nextWeight(100, [90, 95, 100], false)).toBe(105)
  })
  it('goes down when the weight is assistance', () => expect(nextWeight(10, [15, 10], true)).toBe(5))
  it('gives nothing rather than guess or jump', () => {
    expect(nextWeight(100, [100], false)).toBeNull()
    expect(nextWeight(10, [10, 20], false)).toBeNull()
  })
})

describe('flat progress', () => {
  it('asks for effort first when sets are easy', () => {
    expect(kinds(steady([[100, 10, 6], [100, 9, 7]]))).toEqual(['effort'])
  })
  it('asks for sets when effort is there, unless soreness lasts', () => {
    const sets = steady([[100, 10, 9], [100, 9, 9]])
    expect(kinds(sets)).toEqual(['sets'])
    const sore = [1, 3, 5].map(d => checkIn(d, { soreness: { chest: 2 } }))
    expect(kinds(sets, { checkIns: sore })).toEqual([])
  })
  it('does not ask for more on top of many sets', () => {
    const many = Array.from({ length: 12 }, (_, i): Quick => [100, i ? 9 : 10, 9])
    const sets = [31, 28, 24, 21, 17, 14, 10, 7, 3].flatMap(d => session(d, many))
    expect(kinds(sets)).toEqual(['volume'])
  })
})

describe('pain', () => {
  it('suggests a swap when it comes back, and never more weight', () => {
    expect(kinds(steady(full), { range: 12, checkIns: [checkIn(3, pain())] })).not.toContain('weight')
    expect(kinds(steady(full), { range: 12, checkIns: [checkIn(3, pain()), checkIn(9, pain())] })).toContain('pain')
    expect(kinds(steady(full), { range: 12, checkIns: [checkIn(3, pain(3))] })).toContain('pain')
  })
  it('forgets old pain', () => {
    expect(kinds(steady(full), { range: 12, checkIns: [checkIn(40, pain(3))] })).not.toContain('pain')
  })
})

it('suggests only a deload when several exercises decline and sleep is short', () => {
  const names = ['A', 'B', 'C']
  const sets = names.flatMap(name => [110, 105, 100].flatMap((w, i) => session(9 - i * 3, [[w, 10, 8]], name)))
  const templates = names.map(name => template(name))
  const shortNights = [1, 2, 3].map(d => checkIn(d, { sleepHours: 5.5 }))
  expect(kinds(sets, { templates, checkIns: shortNights })).toEqual(['deload'])
  expect(kinds(sets, { templates })).not.toContain('deload')
})

it('holds judgement when a worse result came much later in the workout', () => {
  const usual = [12, 9, 6].flatMap(d => session(d, [[100, 10, 9]], 'Press', 1))
  expect(kinds([...usual, ...session(3, [[100, 8, 9]], 'Press', 6)])).toContain('hold')
  expect(kinds([...usual, ...session(3, [[100, 8, 9]], 'Press', 2)])).not.toContain('hold')
})
