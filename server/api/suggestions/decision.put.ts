import { eq } from 'drizzle-orm'
import { z } from 'zod'
import { suggestionDecisions } from '../../db/schema'

const body = z.object({
  key: z.string().max(300),
  /** Null takes an earlier decision back. */
  decision: z.enum(['accepted', 'dismissed']).nullable(),
})

export default definePrivateHandler(async (event) => {
  const { key, decision } = await readValidatedBody(event, body.parse)
  const db = useDb()
  if (!decision) {
    await db.delete(suggestionDecisions).where(eq(suggestionDecisions.key, key))
    return { saved: true }
  }
  // Stored as Spotr worked it out, not as the page sent it. Already decided means nothing to do.
  const suggestion = (await useSuggestions(event)).open.find(s => s.key === key)
  if (suggestion) await db.insert(suggestionDecisions).values({ key, decision, suggestion })
  return { saved: true }
})
