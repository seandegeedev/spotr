import { sql } from 'drizzle-orm'
import {
  boolean, check, date, doublePrecision, foreignKey, index, integer, jsonb, pgTable, primaryKey, text, timestamp,
} from 'drizzle-orm/pg-core'

const instant = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' })

/*
 * Copied from Hevy. Everything in this block can be deleted and rebuilt from
 * Hevy, so nothing the user enters in Spotr may be stored here.
 */

export const workouts = pgTable('workouts', {
  id: text().primaryKey(),
  title: text().notNull(),
  description: text(),
  routineId: text('routine_id'),
  startTime: instant('start_time').notNull(),
  endTime: instant('end_time').notNull(),
  hevyCreatedAt: instant('hevy_created_at').notNull(),
  hevyUpdatedAt: instant('hevy_updated_at').notNull(),
}, t => [index('workouts_start_time_idx').on(t.startTime)])

export const workoutExercises = pgTable('workout_exercises', {
  workoutId: text('workout_id').notNull().references(() => workouts.id, { onDelete: 'cascade' }),
  position: integer().notNull(),
  templateId: text('template_id').notNull(),
  title: text().notNull(),
  notes: text(),
  supersetId: integer('superset_id'),
}, t => [
  primaryKey({ columns: [t.workoutId, t.position] }),
  index('workout_exercises_template_idx').on(t.templateId),
])

export const workoutSets = pgTable('workout_sets', {
  workoutId: text('workout_id').notNull(),
  exercisePosition: integer('exercise_position').notNull(),
  position: integer().notNull(),
  type: text().notNull(),
  weightKg: doublePrecision('weight_kg'),
  reps: doublePrecision(),
  rpe: doublePrecision(),
  distanceMeters: doublePrecision('distance_meters'),
  durationSeconds: doublePrecision('duration_seconds'),
  customMetric: doublePrecision('custom_metric'),
}, t => [
  primaryKey({ columns: [t.workoutId, t.exercisePosition, t.position] }),
  foreignKey({
    columns: [t.workoutId, t.exercisePosition],
    foreignColumns: [workoutExercises.workoutId, workoutExercises.position],
  }).onDelete('cascade'),
])

export const exerciseTemplates = pgTable('exercise_templates', {
  id: text().primaryKey(),
  title: text().notNull(),
  type: text().notNull(),
  primaryMuscle: text('primary_muscle').notNull(),
  secondaryMuscles: text('secondary_muscles').array().notNull().default(sql`'{}'::text[]`),
  equipment: text(),
  isCustom: boolean('is_custom').notNull().default(false),
})

export const bodyMeasurements = pgTable('body_measurements', {
  date: date({ mode: 'string' }).primaryKey(),
  weightKg: doublePrecision('weight_kg'),
  fatPercent: doublePrecision('fat_percent'),
  leanMassKg: doublePrecision('lean_mass_kg'),
  /** Tape measurements in centimetres, keyed by body part. */
  tape: jsonb().$type<Record<string, number>>().notNull().default({}),
})

/** One row that records how far the copy above has got. */
export const syncState = pgTable('sync_state', {
  id: integer().primaryKey().default(1),
  backfilledAt: instant('backfilled_at'),
  /** Hevy changes up to this moment have been applied. */
  syncedThrough: instant('synced_through'),
  lastSuccessAt: instant('last_success_at'),
  lastAttemptAt: instant('last_attempt_at'),
  lastError: text('last_error'),
  lastWebhookAt: instant('last_webhook_at'),
  /** Set when a check finds a workout that the webhook should have delivered. */
  webhookMissedAt: instant('webhook_missed_at'),
}, t => [check('sync_state_single_row', sql`${t.id} = 1`)])

/*
 * Entered in Spotr. These tables deliberately have no foreign key to the Hevy
 * copy, so rebuilding that copy can never remove them.
 */

export const exerciseSettings = pgTable('exercise_settings', {
  templateId: text('template_id').primaryKey(),
  primaryMuscle: text('primary_muscle').notNull(),
  secondaryMuscles: text('secondary_muscles').array().notNull(),
  updatedAt: instant('updated_at').notNull().defaultNow(),
})
