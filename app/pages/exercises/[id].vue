<script setup lang="ts">
import type { ExerciseDetail } from '#shared/types/progress'

const id = String(useRoute().params.id)
const { data, error, refresh } = await useApi<ExerciseDetail>(`/api/exercises/${encodeURIComponent(id)}`)

const ranges = [{ label: '3 months', days: 91 }, { label: '6 months', days: 182 }, { label: 'All', days: Infinity }]
const range = shallowRef(ranges[1]!)
const units = { load: 'kg', reps: 'reps', time: 's' }

/** Every setup that has sessions, latest first. The chart shows one, because they can't be compared. */
const usedSetups = computed(() => [...new Set(data.value?.sessions.map(s => s.setupId))].map((id) => {
  const setup = data.value!.setups.find(s => s.id === id)
  return { id, label: setup ? setupName(setup) : 'No setup' }
}))
const chosenSetup = ref<string | null>()
const shownSetup = computed(() => usedSetups.value.some(s => s.id === chosenSetup.value) ? chosenSetup.value! : data.value?.currentSetupId ?? null)
const currentSetup = computed(() => data.value?.setups.find(s => s.id === data.value!.currentSetupId) ?? null)
const muscles = computed(() => [data.value!.primaryMuscle, ...data.value!.secondaryMuscles])

const inRange = computed(() => {
  const newest = Date.parse(data.value?.sessions.find(s => s.setupId === shownSetup.value)?.date ?? '')
  return data.value?.sessions.filter(s => s.setupId === shownSetup.value && newest - Date.parse(s.date) <= range.value.days * 86_400_000) ?? []
})
const points = computed(() => inRange.value.filter(s => s.score !== null).map(s => ({
  date: s.date,
  value: s.score!,
  detail: s.bestSet ? formatSet(s.bestSet) : undefined,
  kind: s.ratedScore || data.value!.measure === 'time' ? 'main' as const : 'secondary' as const,
})).reverse())
const hasUnrated = computed(() => points.value.some(p => p.kind === 'secondary'))

const visible = ref(10)
const trend = computed(() => data.value!.trend)
const summary = computed(() => {
  const { status, changePercent, sessions, from, to, reason } = trend.value
  if (reason) return trendReason(trend.value)
  const period = `over ${sessions} comparable sessions, ${formatDay(from!.date)} to ${formatDay(to!.date)}`
  if (status === 'mixed') return `Your results went up and down too much to call ${period}.`
  if (status === 'flat') return `About the same ${period}.`
  return `${status === 'improving' ? 'Up' : 'Down'} ${Math.abs(changePercent!)}% ${period}.`
})
const estimate = computed(() => data.value?.sessions[0]?.estimatedMaxKg ?? null)
</script>

<template>
  <PageState v-if="!data" :error="error" :empty="false" />
  <template v-else>
    <section>
      <NuxtLink :to="`/muscles/${data.primaryMuscle}`" class="text-sm text-muted hover:underline">{{ muscleName(data.primaryMuscle) }}</NuxtLink>
      <h1 class="text-3xl font-semibold text-balance text-highlighted">{{ data.title }}</h1>
      <p class="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
        <StatusBadge :status="trend.status" />
        <span>{{ summary }}</span>
      </p>
      <p v-if="!trend.reason && !trend.usesRpe && data.measure !== 'time'" class="mt-1 text-sm text-muted">
        Less certain: some of these sessions have no RPE, so this compares weight and reps only.
      </p>
      <div v-if="trend.to || estimate" class="mt-6 grid gap-3 sm:grid-cols-3">
        <StatTile v-if="trend.to" label="Best set, latest session" :value="formatSet(trend.to.set)" :note="`Was ${formatSet(trend.from!.set)} on ${formatDay(trend.from!.date)}`" />
        <StatTile v-if="trend.versusBest" label="Last two sessions against your best" :value="formatPercent(trend.versusBest.percent)" :note="`${formatSet(trend.versusBest.set)} on ${formatDay(trend.versusBest.date)}`" />
        <StatTile v-if="estimate" label="Estimated one-rep max" :value="`${estimate} kg`" note="From your latest session" />
      </div>
    </section>

    <section v-if="data.measure">
      <div class="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 class="text-lg font-semibold text-highlighted">{{ data.measure === 'time' ? 'Longest set' : 'Best set each session' }}</h2>
          <p v-if="data.measure !== 'time'" class="text-sm text-muted">
            {{ data.measure === 'load' ? 'Weight adjusted for reps and RPE, so different sets can be compared' : 'Reps adjusted for RPE' }}
          </p>
        </div>
        <div class="flex gap-1">
          <UButton
            v-for="r in ranges" :key="r.label" :label="r.label" size="xs" color="neutral" :variant="range === r ? 'soft' : 'ghost'"
            :aria-pressed="range === r" @click="range = r"
          />
        </div>
      </div>
      <div v-if="usedSetups.length > 1" class="mb-3 flex flex-wrap gap-1">
        <UButton
          v-for="s in usedSetups" :key="s.id ?? 'none'" :label="s.label" size="xs" color="neutral" :variant="shownSetup === s.id ? 'soft' : 'ghost'"
          :aria-pressed="shownSetup === s.id" @click="chosenSetup = s.id"
        />
      </div>
      <ChartLineChart v-if="points.length" :points="points" :unit="units[data.measure]" :label="`${data.title}, best set each session. The table below has every value.`" />
      <p v-else class="py-8 text-center text-muted">Nothing to plot in this period.</p>
      <p v-if="hasUnrated" class="mt-2 flex items-center gap-2 text-sm text-muted">
        <span class="h-0.5 w-4 shrink-0 bg-(--chart-muted)" /> Gray sessions have no RPE. They read low, because spare reps can’t be counted.
      </p>
    </section>

    <section>
      <h2 class="mb-3 text-lg font-semibold text-highlighted">Sessions</h2>
      <ul class="divide-y divide-default rounded-lg border border-default">
        <li v-for="s in data.sessions.slice(0, visible)" :key="s.workoutId" class="px-4 py-3">
          <div class="flex flex-wrap items-baseline justify-between gap-x-4">
            <NuxtLink :to="`/check-in/${s.date}`" class="font-medium text-highlighted hover:underline">{{ formatDay(s.date) }}</NuxtLink>
            <p class="text-sm text-muted">
              Exercise {{ s.order }}<template v-if="s.score !== null && data.measure"> · {{ s.score }} {{ units[data.measure] }}</template>
              <template v-if="s.compared"> · in trend</template>
            </p>
          </div>
          <p class="mt-1 text-sm tabular-nums">{{ s.sets.map(formatSet).join(', ') }}</p>
          <p v-if="usedSetups.length > 1" class="mt-1 text-sm text-muted">{{ usedSetups.find(u => u.id === s.setupId)!.label }}</p>
          <p v-if="s.checkIn" class="mt-1 text-sm text-muted">{{ describeCheckIn(s.checkIn, { id: data.id, muscles }) }}</p>
          <p v-if="s.notes" class="mt-1 text-sm whitespace-pre-line text-muted">{{ s.notes }}</p>
        </li>
      </ul>
      <UButton v-if="data.sessions.length > visible" class="mt-3" variant="outline" color="neutral" @click="visible += 20">Show more</UButton>
    </section>

    <section>
      <h2 class="mb-3 text-lg font-semibold text-highlighted">Setup</h2>
      <div class="flex items-center justify-between gap-4 rounded-lg border border-default p-4">
        <p class="text-sm">{{ currentSetup ? setupName(currentSetup) : 'No machine or attachment recorded' }}</p>
        <SetupEditor :exercise="data" :workout-id="data.sessions[0]!.workoutId" :setup="currentSetup" :setups="data.setups" @saved="refresh()" />
      </div>
    </section>

    <section>
      <h2 class="mb-3 text-lg font-semibold text-highlighted">Muscles</h2>
      <MuscleEditor :exercise="data" @saved="refresh()" />
    </section>
  </template>
</template>
