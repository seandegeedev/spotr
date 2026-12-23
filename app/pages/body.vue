<script setup lang="ts">
import type { BodyEntry } from '#shared/types/progress'

const { data, error } = await useApi<BodyEntry[]>('/api/body')

const weights = computed(() => data.value?.flatMap(e => e.weightKg === null ? [] : [{ date: e.date, value: e.weightKg }]) ?? [])
const latest = computed(() => weights.value.at(-1))
const daysSince = computed(() => latest.value ? Math.floor((Date.now() - Date.parse(latest.value.date)) / 86_400_000) : 0)

/** First and latest value of each tape measurement. */
const tape = computed(() => {
  const parts = new Map<string, { first: number, firstDate: string, last: number, lastDate: string }>()
  for (const entry of data.value ?? []) {
    for (const [part, value] of Object.entries(entry.tape)) {
      const known = parts.get(part)
      if (known) Object.assign(known, { last: value, lastDate: entry.date })
      else parts.set(part, { first: value, firstDate: entry.date, last: value, lastDate: entry.date })
    }
  }
  return [...parts].map(([part, v]) => ({ part: muscleName(part.replace(/_cm$/, '')), ...v, change: Math.round((v.last - v.first) * 10) / 10 }))
})
const signed = (value: number) => `${value > 0 ? '+' : value < 0 ? '−' : ''}${Math.abs(value)} cm`
</script>

<template>
  <PageState v-if="!data?.length" :error="error" :empty="!!data" />
  <template v-else>
    <section>
      <h1 class="text-3xl font-semibold text-highlighted">Body</h1>
      <p v-if="latest" class="mt-2 text-muted">
        {{ latest.value }} kg on {{ formatDay(latest.date) }}.
        <template v-if="daysSince > 14">That was {{ daysSince }} days ago, so Spotr can’t tell yet whether recent strength came with size. Log your weight in Hevy to pick it up again.</template>
      </p>
    </section>
    <section v-if="weights.length">
      <h2 class="mb-3 text-lg font-semibold text-highlighted">Bodyweight</h2>
      <ChartLineChart :points="weights" unit="kg" :label="`Bodyweight from ${formatDay(weights[0]!.date)} to ${formatDay(latest!.date)}`" />
      <details class="mt-3 text-sm">
        <summary class="cursor-pointer text-muted">Show all {{ weights.length }} entries</summary>
        <table class="mt-2 font-mono">
          <tbody>
            <tr v-for="w in [...weights].reverse()" :key="w.date"><td class="pr-6 font-sans text-muted">{{ formatDay(w.date) }}</td><td>{{ w.value }} kg</td></tr>
          </tbody>
        </table>
      </details>
    </section>
    <section v-if="tape.length">
      <h2 class="mb-3 text-lg font-semibold text-highlighted">Measurements</h2>
      <table class="w-full text-left text-sm">
        <thead class="text-muted"><tr><th class="py-2 font-normal">Part</th><th class="font-normal">First</th><th class="font-normal">Latest</th><th class="text-right font-normal">Change</th></tr></thead>
        <tbody class="divide-y divide-default font-mono">
          <tr v-for="t in tape" :key="t.part">
            <td class="py-2 font-sans text-highlighted">{{ t.part }}</td>
            <td class="py-2">{{ t.first }} cm<span class="block font-sans text-muted">{{ formatDay(t.firstDate) }}</span></td>
            <td class="py-2">{{ t.last }} cm<span class="block font-sans text-muted">{{ formatDay(t.lastDate) }}</span></td>
            <td class="text-right">{{ t.firstDate === t.lastDate ? '' : signed(t.change) }}</td>
          </tr>
        </tbody>
      </table>
    </section>
  </template>
</template>
