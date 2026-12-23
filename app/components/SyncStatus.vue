<script setup lang="ts">
const { status, running, failure, sync } = useSync()

const text = computed(() => {
  if (running.value) return status.value?.imported === false ? 'Importing your history' : 'Checking Hevy'
  if (failure.value) return 'Sync failed'
  return status.value?.lastSuccessAt ? `Synced ${formatAgo(status.value.lastSuccessAt)}` : 'Not synced yet'
})
</script>

<template>
  <UButton
    variant="ghost" color="neutral" size="sm" :loading="running" :icon="failure ? 'i-lucide-triangle-alert' : 'i-lucide-refresh-cw'"
    :aria-label="`${text}. Sync now`" @click="sync(true)"
  >
    {{ text }}
  </UButton>
</template>
