<script setup lang="ts">
import type { Overview, TrendStatus } from '#shared/types/progress'

const { data, error } = await useApi<Overview>('/api/overview')

const search = ref('')
const filters: { value: TrendStatus | 'all', label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'improving', label: 'Improving' },
  { value: 'flat', label: 'Flat' },
  { value: 'mixed', label: 'Up and down' },
  { value: 'declining', label: 'Declining' },
]
const filter = ref<TrendStatus | 'all'>('all')
const shown = computed(() => data.value?.exercises.filter(e =>
  (filter.value === 'all' || e.trend.status === filter.value)
  && e.title.toLowerCase().includes(search.value.trim().toLowerCase())) ?? [])
</script>

<template>
  <PageState v-if="!data?.exercises.length" :error="error" :empty="!!data" />
  <template v-else>
    <h1 class="text-3xl font-semibold text-highlighted">Exercises</h1>
    <div class="flex flex-wrap items-center gap-2">
      <UButton
        v-for="f in filters" :key="f.value" :label="f.label" size="sm" color="neutral" :variant="filter === f.value ? 'solid' : 'outline'"
        :aria-pressed="filter === f.value" @click="filter = f.value"
      />
      <UInput v-model="search" type="search" icon="i-lucide-search" placeholder="Find an exercise" aria-label="Find an exercise" class="w-full sm:ml-auto sm:w-56" />
    </div>
    <ExerciseList v-if="shown.length" :exercises="shown" />
    <p v-else class="py-8 text-center text-muted">No exercises match.</p>
  </template>
</template>
