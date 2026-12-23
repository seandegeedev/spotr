<script setup lang="ts">
import type { MuscleDetail } from '#shared/types/progress'

const name = String(useRoute().params.name)
const { data, error } = await useApi<MuscleDetail>(`/api/muscles/${encodeURIComponent(name)}`)

const groups = computed(() => {
  const recent = data.value?.exercises.filter(e => e.trend.reason !== 'not-recent') ?? []
  return [
    { title: 'Main muscle', exercises: recent.filter(e => e.role === 'primary') },
    { title: 'Also trained by', exercises: recent.filter(e => e.role === 'secondary') },
    { title: 'Not trained in the last 4 weeks', exercises: data.value?.exercises.filter(e => e.trend.reason === 'not-recent') ?? [] },
  ].filter(g => g.exercises.length)
})
const summary = computed(() => {
  const { status, changePercent } = data.value!
  if (status === 'unclear') return 'No verdict, because no recent exercise with enough sessions has this as its main muscle.'
  const verdict = status === 'flat' ? 'About the same' : `${status === 'improving' ? 'Up' : 'Down'} ${Math.abs(changePercent!)}%`
  return `${verdict} on average across the exercises that mainly train it.`
})
</script>

<template>
  <PageState v-if="!data" :error="error" :empty="false" />
  <template v-else>
    <section>
      <h1 class="text-3xl font-semibold text-highlighted">{{ muscleName(data.muscle) }}</h1>
      <p class="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
        <StatusBadge :status="data.status" />
        <span>{{ summary }}</span>
      </p>
    </section>
    <section>
      <h2 class="text-lg font-semibold text-highlighted">Working sets per week</h2>
      <p class="mb-3 text-sm text-muted">Sets count as half where this is a secondary muscle.</p>
      <ChartWeekBars :weeks="data.weeks" :average="data.setsPerWeek" :label="`Working sets per week for ${muscleName(data.muscle)}`" />
    </section>
    <section v-for="group in groups" :key="group.title">
      <h2 class="mb-3 text-lg font-semibold text-highlighted">{{ group.title }}</h2>
      <ExerciseList :exercises="group.exercises" />
    </section>
  </template>
</template>
