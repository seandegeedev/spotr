import { asc, desc, gte, isNotNull } from 'drizzle-orm'
import type { H3Event } from 'h3'
import type { Suggestions } from '../../shared/types/suggestions'
import { checkIns, routineExercises, suggestionDecisions } from '../db/schema'
import { suggest } from '../lib/suggestions'

/** Advice needs time to work, so the same one stays away this long after a decision. */
const QUIET_DAYS = 28

export async function useSuggestions(event: H3Event): Promise<Suggestions> {
  const db = useDb()
  const [progress, days, ranges, decisions] = await Promise.all([
    useProgress(event),
    db.select().from(checkIns),
    // The most recently changed routine comes last, so its range is the one used.
    db.select({ templateId: routineExercises.templateId, repsTo: routineExercises.repsTo }).from(routineExercises)
      .where(isNotNull(routineExercises.repsTo)).orderBy(asc(routineExercises.routineUpdatedAt)),
    db.select().from(suggestionDecisions)
      .where(gte(suggestionDecisions.decidedAt, new Date(Date.now() - QUIET_DAYS * 86_400_000)))
      .orderBy(desc(suggestionDecisions.decidedAt)),
  ])
  const decided = new Set(decisions.map(d => d.key))
  const all = suggest({
    progress,
    checkIns: days,
    repRanges: ranges.map(r => ({ templateId: r.templateId, repsTo: r.repsTo! })),
  })
  return {
    open: all.filter(s => !decided.has(s.key)),
    accepted: decisions.filter(d => d.decision === 'accepted')
      .map(d => ({ suggestion: d.suggestion, decidedAt: d.decidedAt.toISOString() })),
  }
}
