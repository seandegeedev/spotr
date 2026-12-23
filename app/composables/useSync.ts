import type { SyncStatus } from '#shared/types/progress'

/** Keeps the copy of Hevy fresh, and reloads what is on screen when it changed. */
export function useSync() {
  const status = useState<SyncStatus | null>('sync-status', () => null)
  const running = useState('sync-running', () => false)
  const failure = useState<string | null>('sync-failure', () => null)

  async function loadStatus() {
    status.value = await $fetch<SyncStatus>('/api/sync')
  }

  async function sync(force = false) {
    if (running.value) return
    running.value = true
    failure.value = null
    try {
      await loadStatus()
      const { changed } = await $fetch('/api/sync', { method: 'POST', body: { force } })
      await loadStatus()
      if (changed) await refreshNuxtData()
    }
    catch (error) {
      failure.value = errorMessage(error)
    }
    finally {
      running.value = false
    }
  }

  return { status, running, failure, sync }
}
