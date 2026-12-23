import { publicMessage, runSync } from '../../lib/sync'

/** The hourly check. Vercel sends CRON_SECRET as a bearer token. */
export default defineEventHandler(async (event) => {
  const cronSecret = process.env.CRON_SECRET ?? ''
  requireAuthorization(event, cronSecret, `Bearer ${cronSecret}`)
  try {
    const result = await runSync(useDb(), useHevy(), { catalogue: true })
    console.log(`Hourly sync: ${result.updated} updated, ${result.deleted} deleted`)
    return result
  }
  catch (error) {
    console.error('Hourly sync:', publicMessage(error))
    throw createError({ statusCode: 502, message: publicMessage(error) })
  }
})
