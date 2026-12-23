import { z } from 'zod'
import { saveSetup, SetupError } from '../../../lib/setups'

// Spaces are tidied so the same setup typed twice isn't stored as two.
const field = z.string().max(60).transform(text => text.trim().replace(/\s+/g, ' '))
const body = z.object({
  workoutId: z.string().max(100),
  scope: z.enum(['all', 'onward', 'once', 'correct']),
  setup: z.object({ machine: field, attachment: field, grip: field, seat: field })
    .refine(setup => Object.values(setup).some(Boolean), 'Fill in at least one field'),
})

export default definePrivateHandler(async (event) => {
  const { workoutId, scope, setup } = await readValidatedBody(event, body.parse)
  try {
    await saveSetup(useDb(), getRouterParam(event, 'id')!, workoutId, scope, setup)
  }
  catch (error) {
    if (error instanceof SetupError) throw createError({ statusCode: 409, message: error.message })
    throw error
  }
  return { saved: true }
})
