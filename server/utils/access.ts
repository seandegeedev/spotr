import type { H3Event } from 'h3'

/** Spotr has one user. With no account configured, nobody gets in. */
export function isAllowedUser(githubId: number): boolean {
  const allowed = String(useRuntimeConfig().allowedGithubId)
  return allowed !== '' && String(githubId) === allowed
}

/**
 * A route that only the signed-in user can call. The check sits on the handler,
 * not on the address, so no spelling of the URL can get around it.
 * Every route in server/api uses this or `requireAuthorization`.
 */
export function definePrivateHandler<T>(handler: (event: H3Event) => T | Promise<T>) {
  return defineEventHandler(async (event): Promise<T> => {
    const { user } = await requireUserSession(event)
    // Checked on every request, so changing the allowed account takes effect at once.
    if (!isAllowedUser(user.id)) throw createError({ statusCode: 403, message: 'This account has no access' })
    setHeader(event, 'cache-control', 'private, no-store')
    return handler(event)
  })
}
