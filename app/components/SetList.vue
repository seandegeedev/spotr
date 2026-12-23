<script setup lang="ts">
import type { SetView } from '#shared/types/progress'

defineProps<{ sets: SetView[] }>()
</script>

<template>
  <!-- A line breaks between sets, never inside one. -->
  <p class="font-mono text-sm">
    <template v-for="(set, i) in sets" :key="i"><span class="inline-block">{{ formatSet(set) }}{{ i < sets.length - 1 ? ',' : '' }}</span>{{ ' ' }}</template>
  </p>
</template>
