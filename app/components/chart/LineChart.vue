<script setup lang="ts">
export interface LinePoint {
  date: string
  value: number
  /** Second line of the tooltip. */
  detail?: string
  /** Points only join up with others of the same kind. */
  kind?: 'main' | 'secondary'
}

const props = defineProps<{ points: LinePoint[], unit: string, label: string }>()

const root = ref<HTMLElement | null>(null)
const width = useChartSize(root)
const active = ref<number | null>(null)
watch(() => props.points, () => active.value = null)

const height = 220
const pad = { top: 12, right: 12, bottom: 24, left: 48 }
const time = (day: string) => Date.parse(`${day}T00:00:00Z`)

const ticks = computed(() => {
  const values = props.points.map(p => p.value)
  return niceTicks(Math.min(...values), Math.max(...values))
})
const range = computed(() => ({ from: time(props.points[0]!.date), to: time(props.points.at(-1)!.date) }))
const x = (day: string) => {
  const { from, to } = range.value
  const inner = width.value - pad.left - pad.right
  return pad.left + (to === from ? inner / 2 : inner * (time(day) - from) / (to - from))
}
const y = (value: number) => {
  const low = ticks.value[0]!
  const high = ticks.value.at(-1)!
  return pad.top + (height - pad.top - pad.bottom) * (1 - (value - low) / (high - low))
}

const placed = computed(() => props.points.map(p => ({ ...p, x: x(p.date), y: y(p.value), kind: p.kind ?? 'main' })))
const lines = computed(() => (['secondary', 'main'] as const).map(kind => ({
  kind,
  path: placed.value.filter(p => p.kind === kind).map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(''),
})))
/** Dots would merge into a blob on a long history. */
const showDots = computed(() => props.points.length * 14 < width.value)
const dateLabels = computed(() => {
  const { from, to } = range.value
  if (from === to) return [{ day: props.points[0]!.date, anchor: 'middle' as const }]
  const day = (t: number) => new Date(t).toISOString().slice(0, 10)
  return [
    { day: day(from), anchor: 'start' as const },
    { day: day((from + to) / 2), anchor: 'middle' as const },
    { day: day(to), anchor: 'end' as const },
  ]
})

const current = computed(() => active.value === null ? null : placed.value[active.value] ?? null)
function point(event: PointerEvent) {
  const at = event.clientX - root.value!.getBoundingClientRect().left
  let nearest = 0
  placed.value.forEach((p, i) => {
    if (Math.abs(p.x - at) <= Math.abs(placed.value[nearest]!.x - at)) nearest = i
  })
  active.value = nearest
}
function step(by: number) {
  const last = props.points.length - 1
  active.value = active.value === null ? last : Math.min(last, Math.max(0, active.value + by))
}
</script>

<template>
  <div ref="root" class="relative">
    <svg
      v-if="width" :width="width" :height="height" role="img" :aria-label="label" tabindex="0"
      class="block touch-pan-y rounded focus-visible:outline-2 focus-visible:outline-primary"
      @pointermove="point" @pointerdown="point" @pointerleave="active = null" @blur="active = null"
      @keydown.left.prevent="step(-1)" @keydown.right.prevent="step(1)"
    >
      <g class="fill-(--ui-text-muted) text-xs font-mono">
        <template v-for="tick in ticks" :key="tick">
          <line :x1="pad.left" :x2="width - pad.right" :y1="y(tick)" :y2="y(tick)" stroke="var(--chart-grid)" />
          <text :x="pad.left - 8" :y="y(tick)" text-anchor="end" dominant-baseline="middle">{{ tick }}</text>
        </template>
        <text v-for="d in dateLabels" :key="d.anchor" :x="x(d.day)" :y="height - 4" :text-anchor="d.anchor" class="font-sans">{{ formatDay(d.day) }}</text>
      </g>
      <line v-if="current" :x1="current.x" :x2="current.x" :y1="pad.top" :y2="height - pad.bottom" stroke="var(--ui-text-dimmed)" />
      <path
        v-for="line in lines" :key="line.kind" :d="line.path" fill="none" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"
        :stroke="line.kind === 'main' ? 'var(--chart-series)' : 'var(--chart-muted)'"
      />
      <template v-for="(p, i) in placed" :key="i">
        <circle
          v-if="showDots || i === active || i === placed.length - 1" :cx="p.x" :cy="p.y" r="4" stroke="var(--chart-surface)" stroke-width="2"
          :fill="p.kind === 'main' ? 'var(--chart-series)' : 'var(--chart-muted)'"
        />
      </template>
    </svg>
    <div
      v-if="current" class="pointer-events-none absolute top-0 z-10 rounded-md border border-default bg-default px-3 py-2 text-sm shadow-md"
      :style="current.x > width / 2 ? { right: `${width - current.x + 12}px` } : { left: `${current.x + 12}px` }"
    >
      <p class="font-mono font-bold text-highlighted">{{ current.value }} {{ unit }}</p>
      <p v-if="current.detail" class="font-mono text-default">{{ current.detail }}</p>
      <p class="text-muted">{{ formatDay(current.date) }}</p>
    </div>
  </div>
</template>
