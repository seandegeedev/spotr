import type { H3Event } from 'h3'

/** Reads the `date` part of the address as a real YYYY-MM-DD day. */
export function requireDay(event: H3Event): string {
  const date = getRouterParam(event, 'date') ?? ''
  const parsed = new Date(`${date}T00:00:00Z`)
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
    throw createError({ statusCode: 400, message: 'Not a valid date' })
  }
  return date
}
