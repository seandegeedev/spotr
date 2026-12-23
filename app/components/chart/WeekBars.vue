<script setup lang="ts">
import type { WeekSets } from '#shared/types/progress'

const props = defineProps<{ weeks: WeekSets[], average: number, label: string }>()

const root = ref<HTMLElement | null>(null)
const width = useChartSize(root)
const active = ref<number | null>(null)
const height = 200
const pad = { top: 20, right: 0, bottom: 24, left: 32 }

const ticks = computed(() => niceTicks(0, Math.max(...props.weeks.map(w => w.sets), 1)))
const y = (value: number) => pad.top + (height - pad.top - pad.bottom) * (1 - value / ticks.value.at(-1)!)
const slot = computed(() => (width.value - pad.left - pad.right) / props.weeks.length)
const bars = computed(() => props.weeks.map((week, i) => {
  const thick = Math.min(24, slot.value - 4)
  const left = pad.left + slot.value * i + (slot.value - thick) / 2
  const top = y(week.sets)
  const r = Math.min(4, y(0) - top)
  return {
    ...week,
    left: pad.left + slot.value * i,
    middle: left + thick / 2,
    path: `M${left},${y(0)}V${top + r}q0,${-r} ${r},${-r}h${thick - 2 * r}q${r},0 ${r},${r}V${y(0)}Z`,
    unfinished: i === props.weeks.length - 1,
  }
}))
const current = computed(() => active.value === null ? null : bars.value[active.value]!)
</script>

<template>
  <div ref="root" class="relative">
    <svg v-if="width" :width="width" :height="height" role="group" :aria-label="label" class="block">
      <g class="fill-(--ui-text-muted) text-xs font-mono">
        <template v-for="tick in ticks" :key="tick">
          <line :x1="pad.left" :x2="width" :y1="y(tick)" :y2="y(tick)" stroke="var(--chart-grid)" />
          <text :x="pad.left - 8" :y="y(tick)" text-anchor="end" dominant-baseline="middle">{{ tick }}</text>
        </template>
        <text :x="bars[0]!.left" :y="height - 4" class="font-sans">{{ formatDay(weeks[0]!.week) }}</text>
        <text :x="width" :y="height - 4" text-anchor="end" class="font-sans">This week</text>
      </g>
      <path
        v-for="bar in bars" :key="bar.week" :d="bar.path" :opacity="current && current.week !== bar.week ? 0.6 : 1"
        :fill="bar.unfinished ? 'var(--chart-muted)' : 'var(--chart-series)'"
      />
      <g v-if="average > 0">
        <line :x1="pad.left" :x2="width" :y1="y(average)" :y2="y(average)" stroke="var(--ui-text-muted)" stroke-width="1.5" stroke-dasharray="6 4" />
        <text :x="width" y="10" text-anchor="end" class="fill-(--ui-text-muted) text-xs">Dashed: 4-week average, {{ average }}</text>
      </g>
      <rect
        v-for="(bar, i) in bars" :key="`hit-${bar.week}`" :x="bar.left" :y="pad.top" :width="slot" :height="height - pad.top - pad.bottom"
        fill="transparent" tabindex="0" :aria-label="`Week of ${formatDay(bar.week)}: ${bar.sets} sets`" class="focus-visible:outline-2 focus-visible:outline-primary"
        @pointerenter="active = i" @pointerdown="active = i" @pointerleave="active = null" @focus="active = i" @blur="active = null"
      />
    </svg>
    <div
      v-if="current" class="pointer-events-none absolute top-0 z-10 rounded-md border border-default bg-default px-3 py-2 text-sm shadow-md"
      :style="current.middle > width / 2 ? { right: `${width - current.middle + 16}px` } : { left: `${current.middle + 16}px` }"
    >
      <p class="font-mono font-bold text-highlighted">{{ current.sets }} sets</p>
      <p class="text-muted">{{ current.unfinished ? 'This week so far' : `Week of ${formatDay(current.week)}` }}</p>
    </div>
  </div>
</template>
