import { eq } from 'drizzle-orm'
import { z } from 'zod'
import { PAIN_AREAS } from '../../../shared/utils/check-in'
import { MUSCLES } from '../../../shared/utils/muscles'
import { checkIns } from '../../db/schema'

const severity = z.union([z.literal(1), z.literal(2), z.literal(3)])
const rating = z.int().min(1).max(5).nullable()
const score = z.int().min(0).max(100).nullable()
const body = z.object({
  sleepHours: z.number().min(0).max(24).nullable(),
  sleepQuality: rating,
  energy: rating,
  // Optional, so a page that was open during an update can still save.
  sleepScore: score.optional(),
  energyScore: score.optional(),
  temperature: z.enum(['cold', 'comfortable', 'hot']).nullable(),
  soreness: z.partialRecord(z.enum(MUSCLES), severity),
  pains: z.array(z.object({
    area: z.enum(PAIN_AREAS),
    side: z.enum(['left', 'right', 'both']).nullable(),
    severity,
    exerciseId: z.string().max(100).nullable(),
  })).max(20),
  notes: z.string().trim().max(2000).transform(text => text || null).nullable(),
})

export default definePrivateHandler(async (event) => {
  const date = requireDay(event)
  const input = await readValidatedBody(event, body.parse)
  const values = { ...input, soreness: input.soreness as Record<string, 1 | 2 | 3>, updatedAt: new Date() }
  const empty = Object.values(input).every(value =>
    value === null || value === undefined || (typeof value === 'object' && Object.keys(value).length === 0))
  const db = useDb()
  // Clearing every field removes the check-in, so it can't pass for a day with nothing wrong.
  if (empty) await db.delete(checkIns).where(eq(checkIns.date, date))
  else await db.insert(checkIns).values({ date, ...values }).onConflictDoUpdate({ target: checkIns.date, set: values })
  return { saved: true }
})
