/** Signs in without GitHub. Only exists under `nuxt dev`. */
export default defineEventHandler(async (event) => {
  if (!import.meta.dev) throw createError({ statusCode: 404 })
  await setUserSession(event, { user: { id: Number(useRuntimeConfig().allowedGithubId), login: 'dev' } })
  return sendRedirect(event, '/')
})
