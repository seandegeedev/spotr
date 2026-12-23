import { and, desc, eq, isNotNull, lt } from 'drizzle-orm'
import type { CheckInDay } from '../../../shared/types/check-in'
import { checkIns } from '../../db/schema'

export default definePrivateHandler(async (event): Promise<CheckInDay> => {
  const date = requireDay(event)
  const db = useDb()
  const [progress, [saved], [earlier]] = await Promise.all([
    useProgress(event),
    db.select().from(checkIns).where(eq(checkIns.date, date)),
    db.select({ sleepHours: checkIns.sleepHours }).from(checkIns)
      .where(and(lt(checkIns.date, date), isNotNull(checkIns.sleepHours)))
      .orderBy(desc(checkIns.date)).limit(1),
  ])
  const { updatedAt: _, ...checkIn } = saved ?? {}
  return {
    checkIn: saved ? checkIn as Omit<typeof saved, 'updatedAt'> : null,
    usualSleepHours: earlier?.sleepHours ?? null,
    exercises: progress.day(date),
    recentExercises: progress.recentExercises(date),
  }
})
