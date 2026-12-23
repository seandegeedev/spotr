import type { SyncStatus } from '../../shared/types/progress'
import { readSyncState } from '../lib/sync'

export default definePrivateHandler(async (): Promise<SyncStatus> => {
  const state = await readSyncState(useDb())
  const { lastWebhookAt, webhookMissedAt } = state
  return {
    imported: state.backfilledAt !== null,
    lastSuccessAt: state.lastSuccessAt?.toISOString() ?? null,
    lastError: state.lastError,
    webhook: !lastWebhookAt ? 'waiting' : webhookMissedAt && webhookMissedAt > lastWebhookAt ? 'missed' : 'working',
  }
})
