<script setup lang="ts">
import type { ExerciseSummary } from '#shared/types/progress'

defineProps<{ exercises: (ExerciseSummary & { setsPerWeek?: number })[] }>()

function detail({ trend, lastTrained }: ExerciseSummary) {
  if (trend.reason === 'not-recent') return `Last trained ${formatDay(lastTrained)}`
  if (trend.reason) return trendReason(trend)
  if (!trend.versusBest) return `${formatSet(trend.from!.set)} → ${formatSet(trend.to!.set)}`
  const { percent, date } = trend.versusBest
  if (percent > 0) return `New best, ${percent}% above ${formatDay(date)}`
  return percent === 0 ? `Level with your best from ${formatDay(date)}` : `${-percent}% below your best from ${formatDay(date)}`
}
</script>

<template>
  <ul class="divide-y divide-default rounded-lg border border-default">
    <li v-for="exercise in exercises" :key="exercise.id">
      <NuxtLink
        :to="`/exercises/${encodeURIComponent(exercise.id)}`"
        class="flex items-center justify-between gap-4 px-4 py-3 hover:bg-elevated focus-visible:outline-2 focus-visible:outline-primary"
      >
        <span class="min-w-0">
          <span class="block truncate font-medium text-highlighted">{{ exercise.title }}</span>
          <span class="block text-sm text-muted">{{ detail(exercise) }}</span>
        </span>
        <span v-if="exercise.trend.reason !== 'not-recent'" class="flex shrink-0 flex-col items-end">
          <StatusBadge :status="exercise.trend.status" :percent="exercise.trend.changePercent" />
          <span v-if="exercise.setsPerWeek !== undefined" class="font-mono text-sm text-muted">{{ exercise.setsPerWeek }} sets/week</span>
        </span>
      </NuxtLink>
    </li>
  </ul>
</template>
