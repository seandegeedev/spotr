import { asc } from 'drizzle-orm'
import type { BodyEntry } from '../../shared/types/progress'
import { bodyMeasurements } from '../db/schema'

export default definePrivateHandler((): Promise<BodyEntry[]> =>
  useDb().select().from(bodyMeasurements).orderBy(asc(bodyMeasurements.date)))
