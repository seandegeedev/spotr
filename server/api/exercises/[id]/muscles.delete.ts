import { eq } from 'drizzle-orm'
import { exerciseSettings } from '../../../db/schema'

/** Goes back to the muscles Hevy lists. */
export default definePrivateHandler(async (event) => {
  await useDb().delete(exerciseSettings).where(eq(exerciseSettings.templateId, getRouterParam(event, 'id')!))
  return { saved: true }
})
