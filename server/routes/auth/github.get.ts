import { sendRedirect } from 'nuxt/server'

export default defineOAuthGitHubEventHandler({
  async onSuccess(event, { user }) {
    if (!isAllowedUser(user.id)) return sendRedirect(event, '/login?error=account')
    await setUserSession(event, { user: { id: user.id, login: user.login } })
    return sendRedirect(event, '/')
  },
  onError(event) {
    return sendRedirect(event, '/login?error=github')
  },
})
