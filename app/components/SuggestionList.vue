<script setup lang="ts">
import type { SuggestionKind, Suggestions } from '#shared/types/suggestions'

const { data, error, refresh } = await useApi<Suggestions>('/api/suggestions')

const icons: Record<SuggestionKind, string> = {
  pain: 'i-lucide-bandage',
  deload: 'i-lucide-battery-low',
  weight: 'i-lucide-chevrons-up',
  effort: 'i-lucide-flame',
  sets: 'i-lucide-list-plus',
  volume: 'i-lucide-gauge',
  hold: 'i-lucide-hourglass',
}

/** A list is only short if it stops. The most useful suggestions come first. */
const SHOWN = 5
const all = ref(false)
const shown = computed(() => all.value ? data.value?.open ?? [] : data.value?.open.slice(0, SHOWN) ?? [])
const hidden = computed(() => (data.value?.open.length ?? 0) - shown.value.length)

const busy = ref<string | null>(null)
const failure = ref<string | null>(null)
async function decide(key: string, decision: 'accepted' | 'dismissed' | null) {
  busy.value = key
  failure.value = null
  const { timeZone } = Intl.DateTimeFormat().resolvedOptions()
  try {
    await $fetch('/api/suggestions/decision', { method: 'PUT', query: { tz: timeZone }, body: { key, decision } })
    await refresh()
  }
  catch (e) {
    failure.value = errorMessage(e)
  }
  finally {
    busy.value = null
  }
}
</script>

<template>
  <section>
    <h2 class="text-lg font-semibold text-highlighted">What to do next</h2>
    <p class="mb-3 text-sm text-muted">A suggestion you accept or dismiss stays away for 4 weeks.</p>
    <UAlert v-if="error || failure" class="mb-3" color="error" variant="subtle" icon="i-lucide-triangle-alert" :title="failure ?? errorMessage(error)" />
    <p v-else-if="data && !data.open.length" class="rounded-lg border border-default p-4 text-muted">Nothing to change right now. Keep going.</p>
    <ul v-if="shown.length" class="divide-y divide-default rounded-lg border border-default">
      <li v-for="s in shown" :key="s.key" class="flex gap-3 p-4">
        <UIcon :name="icons[s.kind]" class="mt-0.5 size-5 shrink-0 text-muted" />
        <div class="min-w-0 flex-1">
          <NuxtLink :to="s.link" class="font-medium text-highlighted hover:underline">{{ s.title }}</NuxtLink>
          <p class="mt-1 text-sm">{{ s.reason }}</p>
          <details class="mt-2 text-sm text-muted">
            <summary class="cursor-pointer">Sets behind this</summary>
            <ul class="mt-2 space-y-2">
              <li v-for="(e, i) in s.evidence" :key="i">
                <p>{{ e.exercise }}, {{ formatDay(e.date) }}</p>
                <p class="text-default tabular-nums">{{ e.sets.map(formatSet).join(', ') }}</p>
              </li>
            </ul>
          </details>
          <div class="mt-3 flex gap-2">
            <UButton size="sm" color="neutral" variant="outline" :loading="busy === s.key" :aria-label="`Accept: ${s.title}`" @click="decide(s.key, 'accepted')">Accept</UButton>
            <UButton size="sm" color="neutral" variant="ghost" :disabled="busy === s.key" :aria-label="`Dismiss: ${s.title}`" @click="decide(s.key, 'dismissed')">Dismiss</UButton>
          </div>
        </div>
      </li>
    </ul>
    <UButton v-if="hidden > 0" class="mt-3" variant="outline" color="neutral" @click="all = true">Show {{ hidden }} more</UButton>

    <template v-if="data?.accepted.length">
      <h3 class="mt-6 mb-2 font-medium text-highlighted">Accepted</h3>
      <ul class="divide-y divide-default rounded-lg border border-default">
        <li v-for="{ suggestion, decidedAt } in data.accepted" :key="suggestion.key" class="flex items-center justify-between gap-4 px-4 py-3">
          <div class="min-w-0">
            <NuxtLink :to="suggestion.link" class="hover:underline">{{ suggestion.title }}</NuxtLink>
            <p class="text-sm text-muted">Since {{ new Date(decidedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) }}</p>
          </div>
          <UButton size="sm" color="neutral" variant="ghost" :loading="busy === suggestion.key" :aria-label="`Undo: ${suggestion.title}`" @click="decide(suggestion.key, null)">Undo</UButton>
        </li>
      </ul>
    </template>
  </section>
</template>
