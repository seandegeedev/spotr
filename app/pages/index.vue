<script setup lang="ts">
import type { Overview } from '#shared/types/progress'

const { data, error } = await useApi<Overview>('/api/overview')

const judged = computed(() => data.value?.exercises.filter(e => e.trend.status !== 'unclear') ?? [])
const improving = computed(() => judged.value.filter(e => e.trend.status === 'improving'))
const newBests = computed(() => judged.value
  .filter(e => (e.trend.versusBest?.percent ?? 0) > 0)
  .sort((a, b) => b.trend.versusBest!.percent - a.trend.versusBest!.percent))
const attention = computed(() => judged.value.filter(e => e.trend.status === 'declining' || e.trend.status === 'mixed'))
const regaining = computed(() => improving.value.filter(e => (e.trend.versusBest?.percent ?? 0) < 0).length)
const bodyweight = computed(() => data.value?.latestBodyweight)
const most = computed(() => Math.max(...data.value?.muscles.map(m => m.setsPerWeek) ?? [], 1))
</script>

<template>
  <PageState v-if="!data?.exercises.length" :error="error" :empty="!!data" />
  <template v-else>
    <section>
      <h1 class="text-3xl font-semibold text-balance text-highlighted">
        {{ judged.length ? `${improving.length} of ${plural(judged.length, 'exercise')} improving` : 'Not enough recent sessions to judge progress' }}
      </h1>
      <p v-if="regaining" class="mt-2 max-w-prose text-muted">
        {{ regaining }} of those {{ regaining === 1 ? 'is' : 'are' }} still below an earlier best, so part of the rise is getting back to where you were.
      </p>
      <div class="mt-6 grid gap-3 sm:grid-cols-3">
        <StatTile label="Working sets this week" :value="String(data.setsThisWeek)" :note="`${data.setsPerWeek} a week over the last 4 weeks`" />
        <StatTile label="Workouts this week" :value="String(data.workoutsThisWeek)" />
        <StatTile label="Bodyweight" :value="bodyweight ? `${bodyweight.weightKg} kg` : 'None'" :note="bodyweight ? `Last logged ${formatDay(bodyweight.date)}` : 'Log it in Hevy'" />
      </div>
    </section>

    <SuggestionList />

    <section>
      <h2 class="text-lg font-semibold text-highlighted">Muscles</h2>
      <p class="text-sm text-muted">Strength change, and weekly sets over the last 4 full weeks. A set counts as half for a secondary muscle.</p>
      <ul class="mt-3 divide-y divide-default rounded-lg border border-default">
        <li v-for="m in data.muscles" :key="m.muscle">
          <NuxtLink
            :to="`/muscles/${m.muscle}`"
            class="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-elevated focus-visible:outline-2 focus-visible:outline-primary sm:grid-cols-[9rem_1fr_7rem]"
          >
            <span class="font-medium text-highlighted">{{ muscleName(m.muscle) }}</span>
            <span class="col-span-2 row-start-2 flex items-center gap-2 sm:col-span-1 sm:row-start-auto">
              <span class="flex-1">
                <span class="block h-2 rounded-r-sm bg-(--chart-series)" :style="{ width: `${100 * m.setsPerWeek / most}%` }" />
              </span>
              <span class="w-20 text-right text-sm text-muted tabular-nums">{{ m.setsPerWeek }} sets</span>
            </span>
            <StatusBadge class="justify-self-end" :status="m.status" :percent="m.changePercent" />
          </NuxtLink>
        </li>
      </ul>
    </section>

    <section v-if="attention.length">
      <h2 class="mb-3 text-lg font-semibold text-highlighted">Worth a look</h2>
      <ExerciseList :exercises="attention" />
    </section>

    <section v-if="newBests.length">
      <h2 class="mb-3 text-lg font-semibold text-highlighted">New bests</h2>
      <ExerciseList :exercises="newBests" />
    </section>
  </template>
</template>
