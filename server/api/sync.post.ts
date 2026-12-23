import { z } from 'zod'
import { claimSync, publicMessage, readSyncState, runSync } from '../lib/sync'

const body = z.object({ force: z.boolean().default(false) })

/** Runs when Spotr opens, and when the user asks. */
export default definePrivateHandler(async (event) => {
  const { force } = await readValidatedBody(event, body.parse)
  const db = useDb()
  const before = await readSyncState(db)
  // A first import takes longer, so leave more room before starting another.
  const interval = !before.backfilledAt && !before.lastError ? 5 * 60_000 : force ? 5_000 : 60_000
  if (!await claimSync(db, interval)) return { changed: false }
  try {
    const { updated, deleted } = await runSync(db, useHevy(), { catalogue: force })
    return { changed: updated + deleted > 0 || force }
  }
  catch (error) {
    throw createError({ statusCode: 502, message: publicMessage(error) })
  }
})
