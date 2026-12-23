import { sql } from 'drizzle-orm'
import type { Pain, Severity, Temperature } from '../../shared/types/check-in'
import type { Suggestion } from '../../shared/types/suggestions'
import {
  boolean, check, date, doublePrecision, foreignKey, index, integer, jsonb, pgTable, primaryKey, smallint, text, timestamp, uniqueIndex, uuid,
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

/** What each routine plans for an exercise. Rep ranges are only set where the user gave one. */
export const routineExercises = pgTable('routine_exercises', {
  routineId: text('routine_id').notNull(),
  position: integer().notNull(),
  routineTitle: text('routine_title').notNull(),
  routineUpdatedAt: instant('routine_updated_at').notNull(),
  templateId: text('template_id').notNull(),
  repsFrom: integer('reps_from'),
  repsTo: integer('reps_to'),
}, t => [primaryKey({ columns: [t.routineId, t.position] })])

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

/** How the user felt on one day. Workouts of that day share it. */
export const checkIns = pgTable('check_ins', {
  date: date({ mode: 'string' }).primaryKey(),
  sleepHours: doublePrecision('sleep_hours'),
  /** 1 is poor and 5 is great, for sleep and energy. */
  sleepQuality: smallint('sleep_quality'),
  energy: smallint(),
  /** Samsung Health's own scores, from 0 to 100. */
  sleepScore: smallint('sleep_score'),
  energyScore: smallint('energy_score'),
  temperature: text().$type<Temperature>(),
  soreness: jsonb().$type<Record<string, Severity>>().notNull().default({}),
  pains: jsonb().$type<Pain[]>().notNull().default([]),
  notes: text(),
  updatedAt: instant('updated_at').notNull().defaultNow(),
})

/**
 * A way of doing an exercise. Another machine, attachment or grip is another
 * setup, and only sessions on the same setup are compared. The seat position
 * is a reminder and doesn't make a new setup. Empty text means not given.
 */
export const exerciseSetups = pgTable('exercise_setups', {
  id: uuid().primaryKey().defaultRandom(),
  templateId: text('template_id').notNull(),
  machine: text().notNull().default(''),
  attachment: text().notNull().default(''),
  grip: text().notNull().default(''),
  seat: text().notNull().default(''),
}, t => [uniqueIndex('exercise_setups_unique_idx').on(t.templateId, t.machine, t.attachment, t.grip)])

/**
 * Which setup a session used. It is tied to the exercise and workout, not to
 * the exercise's position, so reordering in Hevy can't move it.
 */
export const setupUses = pgTable('setup_uses', {
  templateId: text('template_id').notNull(),
  /** Null when the setup covers every session from the start. */
  workoutId: text('workout_id'),
  setupId: uuid('setup_id').notNull().references(() => exerciseSetups.id, { onDelete: 'cascade' }),
  /** Kept here so later sessions keep their setup if the workout is deleted in Hevy. */
  appliesFrom: instant('applies_from').notNull(),
  /** Whether later sessions use it too, until another one is set. */
  carries: boolean().notNull(),
}, t => [primaryKey({ columns: [t.templateId, t.appliesFrom, t.carries] })])

/** What was suggested, why, and what the user decided. */
export const suggestionDecisions = pgTable('suggestion_decisions', {
  id: uuid().primaryKey().defaultRandom(),
  key: text().notNull(),
  decision: text().$type<'accepted' | 'dismissed'>().notNull(),
  /** As it was shown, because the log moves on. */
  suggestion: jsonb().$type<Suggestion>().notNull(),
  decidedAt: instant('decided_at').notNull().defaultNow(),
}, t => [index('suggestion_decisions_decided_at_idx').on(t.decidedAt)])
