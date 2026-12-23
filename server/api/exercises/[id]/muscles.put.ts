import { eq } from 'drizzle-orm'
import { z } from 'zod'
import { MUSCLES } from '../../../../shared/utils/muscles'
import { exerciseSettings, exerciseTemplates } from '../../../db/schema'

const body = z.object({ primary: z.enum(MUSCLES), secondary: z.array(z.enum(MUSCLES)).max(MUSCLES.length) })

/** Corrects which muscles an exercise counts toward, in Spotr only. */
export default definePrivateHandler(async (event) => {
  const templateId = getRouterParam(event, 'id')!
  const { primary, secondary } = await readValidatedBody(event, body.parse)
  const db = useDb()
  const [template] = await db.select({ id: exerciseTemplates.id }).from(exerciseTemplates).where(eq(exerciseTemplates.id, templateId))
  if (!template) throw createError({ statusCode: 404, message: 'Exercise not found' })
  const values = {
    primaryMuscle: primary,
    secondaryMuscles: [...new Set(secondary)].filter(muscle => muscle !== primary),
    updatedAt: new Date(),
  }
  await db.insert(exerciseSettings).values({ templateId, ...values })
    .onConflictDoUpdate({ target: exerciseSettings.templateId, set: values })
  return { saved: true }
})
