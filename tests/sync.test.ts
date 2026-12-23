import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import { migrate } from 'drizzle-orm/pglite/migrator'
import { sql } from 'drizzle-orm'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import * as schema from '../server/db/schema'
import { createHevyClient } from '../server/lib/hevy'
import { saveSetup, setupOf } from '../server/lib/setups'
import { claimSync, readSyncState, receiveWorkout, runSync, type Db } from '../server/lib/sync'

/** A stand-in for Hevy that answers over HTTP like the real one. All data is made up. */
function fakeHevy() {
  const state = {
    workouts: [] as ReturnType<typeof workout>[],
    events: [] as unknown[],
    measurements: [] as unknown[],
    routines: [] as unknown[],
    count: undefined as number | undefined,
    failures: [] as number[],
    requests: [] as string[],
  }
  const template = (id: string) => ({
    id, title: `Exercise ${id}`, type: 'weight_reps', primary_muscle_group: 'chest', secondary_muscle_groups: [], equipment: 'machine', is_custom: false,
  })
  const page = (url: URL, key: string, items: unknown[]) => {
    const size = Number(url.searchParams.get('pageSize'))
    const number = Number(url.searchParams.get('page'))
    return { page: number, page_count: Math.ceil(items.length / size), [key]: items.slice((number - 1) * size, number * size) }
  }
  const answer = (url: URL): unknown => {
    const path = url.pathname.replace('/v1/', '')
    if (path === 'workouts/count') return { workout_count: state.count ?? state.workouts.length }
    if (path === 'workouts') return page(url, 'workouts', state.workouts)
    if (path === 'workouts/events') return page(url, 'events', state.events)
    if (path === 'exercise_templates') return page(url, 'exercise_templates', [template('A')])
    if (path === 'body_measurements') return page(url, 'body_measurements', state.measurements)
    if (path === 'routines') return page(url, 'routines', state.routines)
    const [kind, id] = path.split('/')
    if (kind === 'exercise_templates') return template(id!)
    return state.workouts.find(w => w.id === id)
  }
  const client = createHevyClient({
    apiKey: 'test',
    retryDelays: [0, 0],
    fetch: (async (input: URL) => {
      state.requests.push(input.pathname)
      const failure = state.failures.shift()
      if (failure) return new Response('nope', { status: failure })
      const result = answer(input)
      return result ? Response.json(result) : new Response('missing', { status: 404 })
    }) as typeof fetch,
  })
  return { state, client }
}

function workout(id: string, over: { updated?: string, created?: string, weight?: number, template?: string } = {}) {
  const created = over.created ?? '2026-01-01T10:00:00Z'
  return {
    id, title: 'Push', description: '', routine_id: null, start_time: '2026-01-01T09:00:00+00:00', end_time: created,
    created_at: created, updated_at: over.updated ?? created,
    exercises: [{
      index: 0, title: 'Press', notes: null, pinned_notes: [{ id: 1, content: 'Seat 4', created_at: created }], superset_id: null,
      exercise_template_id: over.template ?? 'A',
      sets: [{ index: 0, type: 'normal', weight_kg: over.weight ?? 50, reps: 10, rpe: 8, distance_meters: null, duration_seconds: null, custom_metric: null }],
    }],
  }
}
const updated = (w: unknown) => ({ type: 'updated', workout: w })
const deleted = (id: string) => ({ type: 'deleted', id, deleted_at: '2026-02-01T00:00:00Z' })

let db: Db
beforeAll(async () => {
  const pglite = drizzle(new PGlite(), { schema })
  await migrate(pglite, { migrationsFolder: 'server/db/migrations' })
  db = pglite
})
let hevy: ReturnType<typeof fakeHevy>
beforeEach(async () => {
  await db.execute(sql`truncate workouts, exercise_templates, exercise_settings, exercise_setups, setup_uses, check_ins, body_measurements, routine_exercises, sync_state cascade`)
  hevy = fakeHevy()
})
const ids = async () => (await db.select({ id: schema.workouts.id }).from(schema.workouts)).map(w => w.id).sort()
const weights = async () => (await db.select({ kg: schema.workoutSets.weightKg }).from(schema.workoutSets)).map(s => s.kg)
const T1 = new Date('2026-02-01T00:00:00Z')
const T2 = new Date('2026-02-02T00:00:00Z')

describe('first import', () => {
  it('loads every page, with exercises and measurements', async () => {
    hevy.state.workouts = Array.from({ length: 23 }, (_, i) => workout(`w${i}`))
    hevy.state.measurements = [{ id: 1, date: '2026-01-05', weight_kg: 80, waist: 82, picture_url: null, created_at: 'x' }]
    expect(await runSync(db, hevy.client, { now: T1 })).toEqual({ mode: 'backfill', updated: 23, deleted: 0 })
    expect(await ids()).toHaveLength(23)
    expect((await db.select().from(schema.workoutExercises))[0]!.notes).toBe('Seat 4')
    expect(await db.select().from(schema.bodyMeasurements)).toEqual([
      { date: '2026-01-05', weightKg: 80, fatPercent: null, leanMassKg: null, tape: { waist: 82 } },
    ])
  })
  it('reads the rep range of each exercise in a routine', async () => {
    const set = (type: string, rep_range: unknown) => ({ type, reps: null, rep_range })
    hevy.state.routines = [{ id: 'r', title: 'Push', updated_at: '2026-01-01T00:00:00Z', exercises: [
      { exercise_template_id: 'A', sets: [set('warmup', { start: 20, end: 25 }), set('normal', { start: 8, end: 12 })] },
      { exercise_template_id: 'B', sets: [set('normal', null)] },
    ] }]
    await runSync(db, hevy.client, { now: T1 })
    expect((await db.select().from(schema.routineExercises)).map(r => [r.templateId, r.repsFrom, r.repsTo]))
      .toEqual([['A', 8, 12], ['B', null, null]])
  })
  it('stops rather than keep a partial history', async () => {
    hevy.state.workouts = [workout('a')]
    hevy.state.count = 2
    await expect(runSync(db, hevy.client, { now: T1 })).rejects.toThrow()
    const state = await readSyncState(db)
    expect(state.backfilledAt).toBeNull()
    expect(state.lastError).not.toBeNull()
  })
  it('can rebuild, dropping what Hevy no longer has and keeping the user\'s settings', async () => {
    hevy.state.workouts = [workout('a'), workout('b')]
    await runSync(db, hevy.client, { now: T1 })
    await db.insert(schema.exerciseSettings).values({ templateId: 'A', primaryMuscle: 'lats', secondaryMuscles: [] })
    hevy.state.workouts = [workout('a')]
    await runSync(db, hevy.client, { now: T2, rebuild: true })
    expect(await ids()).toEqual(['a'])
    expect(await db.select().from(schema.exerciseSettings)).toHaveLength(1)
  })
})

describe('later checks', () => {
  beforeEach(async () => {
    hevy.state.workouts = [workout('a'), workout('b')]
    await runSync(db, hevy.client, { now: T1 })
    hevy.state.requests = []
  })
  it('applies edits, deletions and new exercises', async () => {
    hevy.state.events = [deleted('b'), updated(workout('b', { updated: '2026-02-01T05:00:00Z' })),
      updated(workout('a', { updated: '2026-02-01T04:00:00Z', weight: 60, template: 'NEW' }))]
    expect(await runSync(db, hevy.client, { now: T2 })).toEqual({ mode: 'update', updated: 1, deleted: 1 })
    expect(await ids()).toEqual(['a'])
    expect(await weights()).toEqual([60])
    expect((await db.select().from(schema.exerciseTemplates)).map(t => t.id).sort()).toEqual(['A', 'NEW'])
  })
  it('gives the same result twice, and never goes back to an older version', async () => {
    hevy.state.events = [updated(workout('a', { updated: '2026-02-01T04:00:00Z', weight: 60 }))]
    await runSync(db, hevy.client, { now: T2 })
    await runSync(db, hevy.client, { now: T2 })
    hevy.state.events = [updated(workout('a', { weight: 40 }))]
    await runSync(db, hevy.client, { now: T2 })
    expect((await weights()).sort()).toEqual([50, 60])
  })
  it('does not move on when Hevy fails, so nothing is skipped', async () => {
    hevy.state.failures = [500, 500, 500]
    await expect(runSync(db, hevy.client, { now: T2 })).rejects.toThrow('Hevy answered 500')
    const state = await readSyncState(db)
    expect(state.syncedThrough).toEqual(T1)
    expect(state.lastError).toBe('Hevy answered 500 for workouts')
    await runSync(db, hevy.client, { now: T2 })
    expect(await readSyncState(db)).toMatchObject({ syncedThrough: T2, lastError: null })
  })
  it('retries a rate limit but not a rejected key', async () => {
    hevy.state.failures = [429]
    await runSync(db, hevy.client, { now: T2 })
    hevy.state.requests = []
    hevy.state.failures = [401]
    await expect(runSync(db, hevy.client, { now: T2 })).rejects.toThrow('401')
    expect(hevy.state.requests).toHaveLength(1)
  })
  it('notices a new workout that the webhook did not deliver', async () => {
    hevy.state.events = [updated(workout('c', { created: '2026-02-01T10:00:00Z' }))]
    await runSync(db, hevy.client, { now: T2 })
    expect((await readSyncState(db)).webhookMissedAt).toEqual(T2)
  })
})

describe('webhook', () => {
  it('saves the workout once, however often Hevy repeats it', async () => {
    hevy.state.workouts = [workout('a')]
    await receiveWorkout(db, hevy.client, 'a', T1)
    await receiveWorkout(db, hevy.client, 'a', T1)
    expect(await ids()).toEqual(['a'])
    expect(await weights()).toEqual([50])
    expect((await readSyncState(db)).lastWebhookAt).toEqual(T1)
  })
  it('ignores a workout that is already gone', async () => {
    await receiveWorkout(db, hevy.client, 'gone', T1)
    expect(await ids()).toEqual([])
  })
})

it('lets only one caller start a sync at a time', async () => {
  expect(await claimSync(db, 60_000, T1)).toBe(true)
  expect(await claimSync(db, 60_000, new Date(T1.getTime() + 30_000))).toBe(false)
  expect(await claimSync(db, 60_000, new Date(T1.getTime() + 61_000))).toBe(true)
})

describe('exercise setups', () => {
  const input = (machine: string, seat = '') => ({ machine, attachment: '', grip: '', seat })
  const days = ['2026-01-01', '2026-01-02', '2026-01-03']
  beforeEach(async () => {
    hevy.state.workouts = days.map(day => ({ ...workout(day), start_time: `${day}T09:00:00Z` }))
    await runSync(db, hevy.client, { now: T1 })
  })
  /** The machine each session used, oldest first. */
  const machines = async () => {
    const uses = await db.select().from(schema.setupUses)
    const names = new Map((await db.select().from(schema.exerciseSetups)).map(s => [s.id, s.machine]))
    return days.map(day => names.get(setupOf(day, new Date(`${day}T09:00:00Z`), uses) ?? '') ?? null)
  }

  it('covers every session, or only from one on', async () => {
    await saveSetup(db, 'A', days[1]!, 'all', input('Old'))
    expect(await machines()).toEqual(['Old', 'Old', 'Old'])
    await saveSetup(db, 'A', days[1]!, 'onward', input('New'))
    expect(await machines()).toEqual(['Old', 'New', 'New'])
  })
  it('leaves other sessions alone for a one-off, even on the day a setup started', async () => {
    await saveSetup(db, 'A', days[1]!, 'onward', input('New'))
    await saveSetup(db, 'A', days[1]!, 'once', input('Busy, used another'))
    expect(await machines()).toEqual([null, 'Busy, used another', 'New'])
  })
  it('corrects details without splitting the history', async () => {
    await saveSetup(db, 'A', days[0]!, 'all', input('Matix'))
    await saveSetup(db, 'A', days[2]!, 'correct', input('Matrix', '4'))
    expect(await machines()).toEqual(['Matrix', 'Matrix', 'Matrix'])
    expect(await db.select().from(schema.exerciseSetups)).toHaveLength(1)
  })
  it('refuses what would overwrite other setups', async () => {
    await saveSetup(db, 'A', days[0]!, 'onward', input('One'))
    await saveSetup(db, 'A', days[1]!, 'onward', input('Two'))
    await expect(saveSetup(db, 'A', days[0]!, 'all', input('Three'))).rejects.toThrow('already')
    await expect(saveSetup(db, 'A', days[1]!, 'correct', input('One'))).rejects.toThrow('already')
    await expect(saveSetup(db, 'B', days[1]!, 'onward', input('One'))).rejects.toThrow('not in that workout')
  })
  it('survives a rebuild of the Hevy copy', async () => {
    await saveSetup(db, 'A', days[0]!, 'onward', input('One'))
    await db.insert(schema.checkIns).values({ date: '2026-01-01', sleepHours: 7 })
    await runSync(db, hevy.client, { now: T2, rebuild: true })
    expect(await machines()).toEqual(['One', 'One', 'One'])
    expect(await db.select().from(schema.checkIns)).toHaveLength(1)
  })
})
