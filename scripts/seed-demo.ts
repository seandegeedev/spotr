/**
 * Fills a local database with made-up training, for trying Spotr without a
 * Hevy account and for screenshots. It refuses to touch a database that
 * already has workouts.
 */
import { drizzle } from 'drizzle-orm/node-postgres'
import pg from 'pg'
import * as schema from '../server/db/schema'
import type { HevyClient, HevyMeasurement, HevyTemplate, HevyWorkout } from '../server/lib/hevy'
import { runSync } from '../server/lib/sync'

const DAY = 86_400_000
const WEEKS = 30

/** A repeatable random number from 0 to 1, so every run gives the same log. */
let seed = 7
const random = () => (seed = seed * 16807 % 2147483647) / 2147483647

const exercise = (id: string, title: string, primary: string, secondary: string[], weight: number, weeklyGain: number, step: number) =>
  ({ id, title, primary, secondary, weight, weeklyGain, step })
const plan = [
  [
    exercise('D1', 'Bench Press (Barbell)', 'chest', ['triceps', 'shoulders'], 70, 0.7, 2.5),
    exercise('D2', 'Incline Press (Dumbbell)', 'chest', ['shoulders', 'triceps'], 24, 0.2, 2),
    exercise('D3', 'Lateral Raise (Dumbbell)', 'shoulders', [], 10, 0.02, 1),
    exercise('D4', 'Triceps Pushdown', 'triceps', [], 25, 0.3, 2.5),
  ],
  [
    exercise('D5', 'Lat Pulldown (Cable)', 'lats', ['biceps', 'upper_back'], 55, 0.4, 2.5),
    exercise('D6', 'Seated Row (Cable)', 'upper_back', ['lats', 'biceps'], 50, 0.5, 2.5),
    exercise('D7', 'Preacher Curl (Machine)', 'biceps', [], 25, -0.12, 2.5),
  ],
  [
    exercise('D8', 'Leg Press (Machine)', 'quadriceps', ['glutes', 'hamstrings'], 140, 2, 5),
    exercise('D9', 'Lying Leg Curl (Machine)', 'hamstrings', ['calves'], 35, 0.3, 2.5),
    exercise('D10', 'Standing Calf Raise (Machine)', 'calves', [], 90, 0.6, 5),
  ],
]

const templates: HevyTemplate[] = plan.flat().map(e => ({
  id: e.id, title: e.title, type: 'weight_reps', primary_muscle_group: e.primary, secondary_muscle_groups: e.secondary, equipment: 'machine', is_custom: false,
}))

const now = Date.now()
const workouts: HevyWorkout[] = []
const measurements: HevyMeasurement[] = []
for (let daysAgo = WEEKS * 7; daysAgo >= 1; daysAgo--) {
  const day = WEEKS * 7 - daysAgo
  const start = new Date(now - daysAgo * DAY)
  if (day % 7 === 0) {
    measurements.push({
      date: start.toISOString().slice(0, 10), weight_kg: Math.round((78 + day / 70 + random()) * 10) / 10,
      fat_percent: null, lean_mass_kg: null, ...(day % 56 === 0 && { waist: 84 - day / 100, chest_cm: 102 + day / 80 }),
    })
  }
  if (day % 7 === 6) continue
  const session = day % 3
  workouts.push({
    id: `demo-${day}`, title: ['Push', 'Pull', 'Legs'][session]!, description: null, routine_id: null,
    start_time: start, end_time: new Date(start.getTime() + 70 * 60_000), created_at: start, updated_at: start,
    exercises: plan[session]!.map((e) => {
      const ideal = e.weight + e.weeklyGain * day / 7
      const weight = Math.floor(ideal / e.step) * e.step
      // Extra strength beyond the loaded weight shows up as reps.
      const reps = Math.round(9 + 30 * (ideal - weight) / weight + random() * 1.5)
      return {
        title: e.title, exercise_template_id: e.id, superset_id: null, notes: null, pinned_notes: null,
        sets: [0, 1, 2, 3].map(i => ({
          type: 'normal', weight_kg: weight, reps: Math.max(5, reps - i), rpe: Math.min(10, 7.5 + i / 2),
          distance_meters: null, duration_seconds: null, custom_metric: null,
        })),
      }
    }),
  })
}

const demo: HevyClient = {
  workoutCount: async () => workouts.length,
  workouts: async () => workouts,
  events: async () => [],
  workout: async () => null,
  templates: async () => templates,
  template: async () => null,
  measurements: async () => measurements,
  routines: async () => [],
}

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL })
const db = drizzle(pool, { schema })
if (await db.$count(schema.workouts)) throw new Error('This database already has workouts, so nothing was changed.')
const { updated } = await runSync(db, demo)
console.log(`Added ${updated} made-up workouts.`)
await pool.end()
