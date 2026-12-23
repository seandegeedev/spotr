<script setup lang="ts">
defineProps<{ label: string, value: string, note?: string }>()
</script>

<template>
  <div class="rounded-lg border border-default p-4">
    <p class="text-sm text-muted">{{ label }}</p>
    <p class="mt-1 font-mono text-2xl font-bold text-highlighted">{{ value }}</p>
    <p v-if="note" class="mt-1 text-sm text-muted">{{ note }}</p>
  </div>
</template>
