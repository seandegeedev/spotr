<script setup lang="ts">
/** Covers what a page shows while it has no data. */
defineProps<{ error: unknown, empty: boolean }>()
const { status, running } = useSync()
</script>

<template>
  <UAlert v-if="error" color="error" variant="subtle" icon="i-lucide-triangle-alert" :title="errorMessage(error)" />
  <div v-else-if="empty && !running && status" class="py-16 text-center">
    <p class="font-medium text-highlighted">Nothing here yet</p>
    <p class="mt-1 text-muted">Log a workout in Hevy, then sync again.</p>
  </div>
  <div v-else class="flex flex-col items-center gap-3 py-16 text-muted" role="status">
    <UIcon name="i-lucide-loader-circle" class="size-6 animate-spin" />
    <p v-if="status && !status.imported">Importing your Hevy history. This takes about half a minute.</p>
    <p v-else>Loading</p>
  </div>
</template>
