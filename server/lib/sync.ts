import { and, eq, inArray, isNull, lt, lte, notInArray, or, sql } from 'drizzle-orm'
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core'
import * as schema from '../db/schema'
import type { HevyClient, HevyMeasurement, HevyRoutine, HevyTemplate, HevyWorkout } from './hevy'

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>

const {
  workouts, workoutExercises, workoutSets, exerciseTemplates, bodyMeasurements, routineExercises, syncState,
} = schema

/** Re-read a little of the past on every check, so clock differences can't hide a change. */
const OVERLAP_MS = 10 * 60 * 1000
/** A workout older than this that only turned up in a check was missed by the webhook. */
const WEBHOOK_GRACE_MS = 10 * 60 * 1000

export interface SyncResult { mode: 'backfill' | 'update', updated: number, deleted: number }

/**
 * Stores one workout, replacing any earlier copy of it. Applying the same
 * workout again changes nothing, and an older version never replaces a newer one.
 */
export async function saveWorkout(db: Db, workout: HevyWorkout): Promise<'inserted' | 'updated' | 'stale'> {
  return db.transaction(async (tx) => {
    const values = {
      title: workout.title,
      description: workout.description,
      routineId: workout.routine_id,
      startTime: workout.start_time,
      endTime: workout.end_time,
      hevyCreatedAt: workout.created_at,
      hevyUpdatedAt: workout.updated_at,
    }
    const [saved] = await tx.insert(workouts)
      .values({ id: workout.id, ...values })
      .onConflictDoUpdate({
        target: workouts.id,
        set: values,
        setWhere: lte(workouts.hevyUpdatedAt, sql`excluded.hevy_updated_at`),
      })
      // xmax is 0 only on a freshly inserted row.
      .returning({ inserted: sql<boolean>`(xmax = 0)` })
    if (!saved) return 'stale'

    await tx.delete(workoutExercises).where(eq(workoutExercises.workoutId, workout.id))
    const exercises = workout.exercises.map((exercise, position) => ({
      workoutId: workout.id,
      position,
      templateId: exercise.exercise_template_id,
      title: exercise.title,
      notes: exercise.pinned_notes?.map(note => note.content).join('\n') || exercise.notes || null,
      supersetId: exercise.superset_id,
    }))
    if (exercises.length) await tx.insert(workoutExercises).values(exercises)

    const sets = workout.exercises.flatMap((exercise, exercisePosition) => exercise.sets.map((set, position) => ({
      workoutId: workout.id,
      exercisePosition,
      position,
      type: set.type,
      weightKg: set.weight_kg,
      reps: set.reps,
      rpe: set.rpe,
      distanceMeters: set.distance_meters,
      durationSeconds: set.duration_seconds,
      customMetric: set.custom_metric,
    })))
    if (sets.length) await tx.insert(workoutSets).values(sets)
    return saved.inserted ? 'inserted' : 'updated'
  })
}

async function saveTemplates(db: Db, templates: HevyTemplate[]) {
  if (!templates.length) return
  const byId = new Map(templates.map(t => [t.id, t]))
  await db.insert(exerciseTemplates)
    .values([...byId.values()].map(t => ({
      id: t.id,
      title: t.title,
      type: t.type,
      primaryMuscle: t.primary_muscle_group,
      secondaryMuscles: t.secondary_muscle_groups,
      equipment: t.equipment,
      isCustom: t.is_custom,
    })))
    .onConflictDoUpdate({
      target: exerciseTemplates.id,
      set: {
        title: sql`excluded.title`,
        type: sql`excluded.type`,
        primaryMuscle: sql`excluded.primary_muscle`,
        secondaryMuscles: sql`excluded.secondary_muscles`,
        equipment: sql`excluded.equipment`,
        isCustom: sql`excluded.is_custom`,
      },
    })
}

/** Fetches any exercise that has been logged but is not in the catalogue yet. */
async function saveMissingTemplates(db: Db, hevy: HevyClient) {
  const missing = await db.selectDistinct({ id: workoutExercises.templateId })
    .from(workoutExercises)
    .leftJoin(exerciseTemplates, eq(exerciseTemplates.id, workoutExercises.templateId))
    .where(isNull(exerciseTemplates.id))
  for (const { id } of missing) {
    const template = await hevy.template(id)
    if (template) await saveTemplates(db, [template])
  }
}

const MEASUREMENT_FIELDS = new Set(['id', 'date', 'created_at', 'weight_kg', 'fat_percent', 'lean_mass_kg'])

async function replaceMeasurements(db: Db, measurements: HevyMeasurement[]) {
  const byDate = new Map(measurements.map(m => [m.date, m]))
  const rows = [...byDate.values()].map(m => ({
    date: m.date,
    weightKg: m.weight_kg,
    fatPercent: m.fat_percent,
    leanMassKg: m.lean_mass_kg,
    tape: Object.fromEntries(Object.entries(m).filter(
      (entry): entry is [string, number] => !MEASUREMENT_FIELDS.has(entry[0]) && typeof entry[1] === 'number',
    )),
  }))
  await db.transaction(async (tx) => {
    await tx.delete(bodyMeasurements)
    if (rows.length) await tx.insert(bodyMeasurements).values(rows).onConflictDoNothing()
  })
}

async function replaceRoutines(db: Db, routines: HevyRoutine[]) {
  const byId = new Map(routines.map(r => [r.id, r]))
  const rows = [...byId.values()].flatMap(routine => routine.exercises.map((exercise, position) => {
    const range = exercise.sets.find(set => set.type !== 'warmup' && set.rep_range?.end)?.rep_range
    return {
      routineId: routine.id,
      position,
      routineTitle: routine.title,
      routineUpdatedAt: routine.updated_at,
      templateId: exercise.exercise_template_id,
      repsFrom: range?.start ?? null,
      repsTo: range?.end ?? null,
    }
  }))
  await db.transaction(async (tx) => {
    await tx.delete(routineExercises)
    if (rows.length) await tx.insert(routineExercises).values(rows).onConflictDoNothing()
  })
}

export async function readSyncState(db: Db) {
  await db.insert(syncState).values({ id: 1 }).onConflictDoNothing()
  const [state] = await db.select().from(syncState).where(eq(syncState.id, 1))
  return state!
}

/**
 * Returns true for one caller per interval, so opening Spotr in several tabs
 * at once doesn't start several syncs.
 */
export async function claimSync(db: Db, intervalMs: number, now = new Date()): Promise<boolean> {
  await readSyncState(db)
  const claimed = await db.update(syncState)
    .set({ lastAttemptAt: now })
    .where(and(
      eq(syncState.id, 1),
      or(isNull(syncState.lastAttemptAt), lt(syncState.lastAttemptAt, new Date(now.getTime() - intervalMs))),
    ))
    .returning({ id: syncState.id })
  return claimed.length > 0
}

/**
 * Brings the copy up to date. The first run imports everything; later runs
 * apply only what changed. `catalogue` also refreshes exercises, body
 * measurements and routines, which Hevy offers no change list for.
 */
export async function runSync(
  db: Db, hevy: HevyClient, options: { catalogue?: boolean, rebuild?: boolean, now?: Date } = {},
): Promise<SyncResult> {
  const startedAt = options.now ?? new Date()
  const state = await readSyncState(db)
  await db.update(syncState).set({ lastAttemptAt: startedAt }).where(eq(syncState.id, 1))
  try {
    const result = options.rebuild || !state.backfilledAt || !state.syncedThrough
      ? await backfill(db, hevy, startedAt)
      : await applyChanges(db, hevy, state.syncedThrough, startedAt)

    if (options.catalogue || result.mode === 'backfill') {
      await saveTemplates(db, await hevy.templates())
      await replaceMeasurements(db, await hevy.measurements())
      await replaceRoutines(db, await hevy.routines())
    }
    await saveMissingTemplates(db, hevy)

    await db.update(syncState).set({
      // Two syncs can overlap, so never move backwards.
      syncedThrough: sql`greatest(${syncState.syncedThrough}, ${startedAt.toISOString()}::timestamptz)`,
      backfilledAt: result.mode === 'backfill' ? startedAt : state.backfilledAt,
      lastSuccessAt: new Date(),
      lastError: null,
    }).where(eq(syncState.id, 1))
    return result
  }
  catch (error) {
    await db.update(syncState)
      .set({ lastError: publicMessage(error) })
      .where(eq(syncState.id, 1))
    throw error
  }
}

/** Database errors can quote the row being written, so only Hevy's are shown as they are. */
export function publicMessage(error: unknown): string {
  return error instanceof Error && error.name === 'HevyError' ? error.message : 'Spotr could not save the latest data'
}

async function backfill(db: Db, hevy: HevyClient, startedAt: Date): Promise<SyncResult> {
  const found = new Map<string, HevyWorkout>()
  let complete = false
  // A workout deleted while pages load shifts the rest up, which can hide one.
  for (let attempt = 0; attempt < 2 && !complete; attempt++) {
    found.clear()
    for (const workout of await hevy.workouts()) found.set(workout.id, workout)
    complete = found.size === await hevy.workoutCount()
  }
  if (!complete) throw new Error('The workouts loaded do not match the number Hevy reports')

  let updated = 0
  for (const workout of found.values()) {
    if (await saveWorkout(db, workout) !== 'stale') updated++
  }

  // Remove what Hevy no longer has, but keep anything saved since the import began.
  const removed = await db.delete(workouts)
    .where(and(
      lt(workouts.hevyCreatedAt, new Date(startedAt.getTime() - OVERLAP_MS)),
      found.size ? notInArray(workouts.id, [...found.keys()]) : undefined,
    ))
    .returning({ id: workouts.id })
  return { mode: 'backfill', updated, deleted: removed.length }
}

async function applyChanges(db: Db, hevy: HevyClient, syncedThrough: Date, startedAt: Date): Promise<SyncResult> {
  const events = await hevy.events(new Date(syncedThrough.getTime() - OVERLAP_MS))
  const deletedIds = new Set(events.flatMap(event => event.type === 'deleted' ? [event.id] : []))

  let updated = 0
  let webhookMissed = false
  for (const event of events) {
    if (event.type !== 'updated' || deletedIds.has(event.workout.id)) continue
    const outcome = await saveWorkout(db, event.workout)
    if (outcome !== 'stale') updated++
    if (outcome === 'inserted' && startedAt.getTime() - event.workout.created_at.getTime() > WEBHOOK_GRACE_MS) {
      webhookMissed = true
    }
  }

  const removed = deletedIds.size
    ? await db.delete(workouts).where(inArray(workouts.id, [...deletedIds])).returning({ id: workouts.id })
    : []
  if (webhookMissed) await db.update(syncState).set({ webhookMissedAt: startedAt }).where(eq(syncState.id, 1))
  return { mode: 'update', updated, deleted: removed.length }
}

/** Handles Hevy telling Spotr that a new workout was saved. */
export async function receiveWorkout(db: Db, hevy: HevyClient, workoutId: string, now = new Date()) {
  await readSyncState(db)
  await db.update(syncState).set({ lastWebhookAt: now }).where(eq(syncState.id, 1))
  const workout = await hevy.workout(workoutId)
  if (!workout) return
  await saveWorkout(db, workout)
  await saveMissingTemplates(db, hevy)
}
