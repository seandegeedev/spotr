<script setup lang="ts">
import type { TrendStatus } from '#shared/types/progress'

const props = defineProps<{ status: TrendStatus, percent?: number | null }>()

const looks: Record<TrendStatus, { icon: string, label: string, color: string }> = {
  improving: { icon: 'i-lucide-trending-up', label: 'Improving', color: 'var(--status-good)' },
  flat: { icon: 'i-lucide-minus', label: 'Flat', color: 'var(--ui-text-muted)' },
  declining: { icon: 'i-lucide-trending-down', label: 'Declining', color: 'var(--status-bad)' },
  mixed: { icon: 'i-lucide-activity', label: 'Up and down', color: 'var(--status-mixed)' },
  unclear: { icon: 'i-lucide-circle-help', label: 'No verdict', color: 'var(--ui-text-dimmed)' },
}
const look = computed(() => looks[props.status])
// A percentage on a mixed result would claim more than the data shows.
const showPercent = computed(() => props.percent != null && (props.status === 'improving' || props.status === 'declining'))
</script>

<template>
  <span class="inline-flex items-center gap-1.5 whitespace-nowrap text-sm">
    <UIcon :name="look.icon" class="size-4 shrink-0" :style="{ color: look.color }" />
    <span v-if="showPercent" class="font-mono font-bold text-highlighted">{{ formatPercent(percent!) }}</span>
    <span :class="showPercent ? 'sr-only' : 'text-muted'">{{ look.label }}</span>
  </span>
</template>
