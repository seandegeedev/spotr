import { z } from 'zod'
import { publicMessage, receiveWorkout } from '../../lib/sync'

const body = z.object({ workoutId: z.uuid() })

/**
 * Hevy calls this when a new workout is saved. It must get a 200 within five
 * seconds, and it removes the webhook after repeated failures, so this answers
 * first and fetches the workout afterwards. If that fetch fails, the hourly
 * check still finds the workout.
 */
export default defineEventHandler(async (event) => {
  const { hevyWebhookSecret } = useRuntimeConfig()
  requireAuthorization(event, hevyWebhookSecret, hevyWebhookSecret)
  const { workoutId } = await readValidatedBody(event, body.parse)
  event.waitUntil(
    receiveWorkout(useDb(), useHevy(), workoutId)
      .then(() => console.log('Hevy webhook: handled'))
      .catch(error => console.error('Hevy webhook:', publicMessage(error))),
  )
  setResponseStatus(event, 200)
  return { received: true }
})
