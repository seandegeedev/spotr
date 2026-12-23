import { z } from 'zod'

/** Client for the parts of the Hevy API that Spotr reads. It has no write calls. */

const instant = z.string().transform((value, ctx) => {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) {
    ctx.addIssue({ code: 'custom', message: 'Invalid timestamp' })
    return z.NEVER
  }
  return date
})
const optionalNumber = z.number().nullish().transform(v => v ?? null)
const optionalText = z.string().nullish().transform(v => v ?? null)

const hevySet = z.object({
  type: z.string(),
  weight_kg: optionalNumber,
  reps: optionalNumber,
  rpe: optionalNumber,
  distance_meters: optionalNumber,
  duration_seconds: optionalNumber,
  custom_metric: optionalNumber,
})

const hevyWorkout = z.object({
  id: z.string(),
  title: z.string(),
  description: optionalText,
  routine_id: optionalText,
  start_time: instant,
  end_time: instant,
  created_at: instant,
  updated_at: instant,
  exercises: z.array(z.object({
    title: z.string(),
    exercise_template_id: z.string(),
    superset_id: optionalNumber,
    // `notes` is deprecated in favour of `pinned_notes`, so read either.
    notes: optionalText,
    pinned_notes: z.array(z.object({ content: z.string() })).nullish(),
    sets: z.array(hevySet),
  })),
})
export type HevyWorkout = z.infer<typeof hevyWorkout>

const hevyTemplate = z.object({
  id: z.string(),
  title: z.string(),
  type: z.string(),
  primary_muscle_group: z.string(),
  secondary_muscle_groups: z.array(z.string()).nullish().transform(v => v ?? []),
  equipment: optionalText,
  is_custom: z.boolean().nullish().transform(v => v ?? false),
})
export type HevyTemplate = z.infer<typeof hevyTemplate>

const hevyMeasurement = z.looseObject({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  weight_kg: optionalNumber,
  fat_percent: optionalNumber,
  lean_mass_kg: optionalNumber,
})
export type HevyMeasurement = z.infer<typeof hevyMeasurement>

const hevyRoutine = z.object({
  id: z.string(),
  title: z.string(),
  updated_at: instant,
  exercises: z.array(z.object({
    exercise_template_id: z.string(),
    sets: z.array(z.object({
      type: z.string(),
      rep_range: z.object({ start: optionalNumber, end: optionalNumber }).nullish(),
    })),
  })),
})
export type HevyRoutine = z.infer<typeof hevyRoutine>

const hevyEvent = z.discriminatedUnion('type', [
  z.object({ type: z.literal('updated'), workout: hevyWorkout }),
  z.object({ type: z.literal('deleted'), id: z.string() }),
])
export type HevyEvent = z.infer<typeof hevyEvent>

const paged = { page_count: z.number() }
const workoutPage = z.object({ ...paged, workouts: z.array(hevyWorkout) })
const eventPage = z.object({ ...paged, events: z.array(hevyEvent) })
const templatePage = z.object({ ...paged, exercise_templates: z.array(hevyTemplate) })
const routinePage = z.object({ ...paged, routines: z.array(hevyRoutine) })
const measurementPage = z.object({ ...paged, body_measurements: z.array(hevyMeasurement) })

export class HevyError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message)
    this.name = 'HevyError'
  }
}

export interface HevyClientOptions {
  apiKey: string
  fetch?: typeof fetch
  /** Waits between attempts, in milliseconds. Hevy sends no Retry-After. */
  retryDelays?: number[]
}

export type HevyClient = ReturnType<typeof createHevyClient>

export function createHevyClient({ apiKey, fetch: doFetch = fetch, retryDelays = [1000, 4000, 10000] }: HevyClientOptions) {
  if (!apiKey) throw new HevyError('The Hevy API key is not set')

  async function get<T>(path: string, schema: z.ZodType<T>, query: Record<string, string | number> = {}): Promise<T> {
    const url = new URL(`https://api.hevyapp.com/v1/${path}`)
    for (const [key, value] of Object.entries(query)) url.searchParams.set(key, String(value))

    for (let attempt = 0; ; attempt++) {
      let failure: HevyError
      try {
        const response = await doFetch(url, { headers: { 'api-key': apiKey }, signal: AbortSignal.timeout(15000) })
        if (response.ok) {
          const parsed = schema.safeParse(await response.json())
          if (parsed.success) return parsed.data
          // Name the field only: the value could be personal data.
          const where = parsed.error.issues[0]?.path.join('.')
          throw new HevyError(`Hevy sent an unexpected response for ${path.split('/')[0]} (${where})`, 200)
        }
        failure = new HevyError(`Hevy answered ${response.status} for ${path.split('/')[0]}`, response.status)
      }
      catch (error) {
        if (error instanceof HevyError) throw error
        failure = new HevyError('Hevy could not be reached')
      }
      const retryable = failure.status === undefined || failure.status === 429 || failure.status >= 500
      const delay = retryDelays[attempt]
      if (!retryable || delay === undefined) throw failure
      await new Promise(resolve => setTimeout(resolve, delay))
    }
  }

  async function all<P extends { page_count: number }, T>(
    path: string, schema: z.ZodType<P>, pick: (page: P) => T[], query: Record<string, string | number>,
  ): Promise<T[]> {
    const items: T[] = []
    for (let page = 1; ; page++) {
      const result = await get(path, schema, { ...query, page })
      items.push(...pick(result))
      if (page >= result.page_count) return items
    }
  }

  async function orNull<T>(request: Promise<T>): Promise<T | null> {
    try {
      return await request
    }
    catch (error) {
      if (error instanceof HevyError && error.status === 404) return null
      throw error
    }
  }

  return {
    workoutCount: async () => (await get('workouts/count', z.object({ workout_count: z.number() }))).workout_count,
    workouts: () => all('workouts', workoutPage, p => p.workouts, { pageSize: 10 }),
    /** Newest first, as Hevy returns them. */
    events: (since: Date) => all('workouts/events', eventPage, p => p.events, { pageSize: 10, since: since.toISOString() }),
    workout: (id: string) => orNull(get(`workouts/${encodeURIComponent(id)}`, hevyWorkout)),
    templates: () => all('exercise_templates', templatePage, p => p.exercise_templates, { pageSize: 100 }),
    template: (id: string) => orNull(get(`exercise_templates/${encodeURIComponent(id)}`, hevyTemplate)),
    routines: () => all('routines', routinePage, p => p.routines, { pageSize: 10 }),
    measurements: () => all('body_measurements', measurementPage, p => p.body_measurements, { pageSize: 10 }),
  }
}
