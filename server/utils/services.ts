import { createHash, timingSafeEqual } from 'node:crypto'
import { and, asc, eq, isNotNull, ne } from 'drizzle-orm'
import type { H3Event } from 'h3'
import * as schema from '../db/schema'
import { createHevyClient } from '../lib/hevy'
import { analyse } from '../lib/progress'

export const useHevy = () => createHevyClient({ apiKey: useRuntimeConfig().hevyApiKey })

/** Rejects the request unless its Authorization header is exactly `expected`. */
export function requireAuthorization(event: H3Event, secret: string, expected: string) {
  const digest = (value: string) => createHash('sha256').update(value).digest()
  const given = getHeader(event, 'authorization') ?? ''
  // An unset secret must never mean open access.
  if (!secret || !timingSafeEqual(digest(given), digest(expected))) {
    // Hevy drops a webhook that keeps failing, so a wrong secret has to be easy to spot.
    console.warn('Rejected, wrong or missing authorization:', event.path.split('?')[0])
    throw createError({ statusCode: 401, message: 'Unauthorized' })
  }
}

function timezoneOf(event: H3Event): string {
  const { tz } = getQuery(event)
  try {
    return new Intl.DateTimeFormat('en', { timeZone: String(tz ?? 'UTC') }).resolvedOptions().timeZone
  }
  catch {
    return 'UTC'
  }
}

/** Loads the log and works out progress, with weeks in the caller's time zone. */
export async function useProgress(event: H3Event) {
  const db = useDb()
  const { workouts, workoutExercises, workoutSets, exerciseTemplates, exerciseSettings, bodyMeasurements, checkIns, exerciseSetups, setupUses } = schema
  const [sets, templates, settings, bodyweights, days, setups, uses] = await Promise.all([
    db.select({
      workoutId: workouts.id,
      workoutTitle: workouts.title,
      startTime: workouts.startTime,
      exercisePosition: workoutExercises.position,
      templateId: workoutExercises.templateId,
      notes: workoutExercises.notes,
      type: workoutSets.type,
      weightKg: workoutSets.weightKg,
      reps: workoutSets.reps,
      rpe: workoutSets.rpe,
      durationSeconds: workoutSets.durationSeconds,
    })
      .from(workoutSets)
      .innerJoin(workoutExercises, and(
        eq(workoutExercises.workoutId, workoutSets.workoutId),
        eq(workoutExercises.position, workoutSets.exercisePosition),
      ))
      .innerJoin(workouts, eq(workouts.id, workoutSets.workoutId))
      .where(ne(workoutSets.type, 'warmup'))
      .orderBy(asc(workouts.startTime), asc(workouts.id), asc(workoutSets.exercisePosition), asc(workoutSets.position)),
    db.select().from(exerciseTemplates),
    db.select().from(exerciseSettings),
    db.select({ date: bodyMeasurements.date, weightKg: bodyMeasurements.weightKg })
      .from(bodyMeasurements)
      .where(isNotNull(bodyMeasurements.weightKg))
      .orderBy(asc(bodyMeasurements.date)),
    db.select().from(checkIns),
    db.select().from(exerciseSetups).orderBy(asc(exerciseSetups.machine), asc(exerciseSetups.attachment), asc(exerciseSetups.grip)),
    db.select().from(setupUses),
  ])
  return analyse({
    sets,
    templates,
    settings,
    bodyweights: bodyweights.map(b => ({ date: b.date, weightKg: b.weightKg! })),
    checkIns: days.map(({ updatedAt: _, ...day }) => day),
    setups,
    setupUses: uses,
    timezone: timezoneOf(event),
    now: new Date(),
  })
}
