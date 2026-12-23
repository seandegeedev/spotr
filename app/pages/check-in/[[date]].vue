<script setup lang="ts">
import type { CheckIn, CheckInDay, Pain, Severity, Temperature } from '#shared/types/check-in'

definePageMeta({ validate: ({ params }) => !params.date || /^\d{4}-\d{2}-\d{2}$/.test(String(params.date)) })
const date = String(useRoute().params.date || today())
const { data, error, refresh } = await useApi<CheckInDay>(`/api/check-ins/${date}`)

const saved = data.value?.checkIn
const form = reactive<Omit<CheckIn, 'date'>>({
  sleepHours: saved?.sleepHours ?? null,
  sleepQuality: saved?.sleepQuality ?? null,
  energy: saved?.energy ?? null,
  sleepScore: saved?.sleepScore ?? null,
  energyScore: saved?.energyScore ?? null,
  temperature: saved?.temperature ?? null,
  soreness: { ...saved?.soreness },
  pains: saved?.pains.map(pain => ({ ...pain })) ?? [],
  notes: saved?.notes ?? null,
})
const { state, failure, save } = useAutosave(form, body =>
  // `keepalive` lets the last save finish when the phone is locked or the app is closed.
  $fetch(`/api/check-ins/${date}`, { method: 'PUT', body, keepalive: true }))

const isToday = date === today()
const linkTo = (day: string) => day === today() ? '/check-in' : `/check-in/${day}`

function changeSleep(by: number) {
  // The first tap fills in the usual night, which is often already right.
  form.sleepHours = form.sleepHours === null
    ? data.value?.usualSleepHours ?? 8
    : Math.min(24, Math.max(0, form.sleepHours + by))
}

const ratings = [1, 2, 3, 4, 5].map(value => ({ value, label: String(value) }))
const temperatures: { value: Temperature, label: string }[] = [
  { value: 'cold', label: 'Cold' }, { value: 'comfortable', label: 'Comfortable' }, { value: 'hot', label: 'Hot' },
]
const severities = ([1, 2, 3] as const).map(value => ({ value, label: muscleName(SEVERITIES[value]) }))

const soreMuscles = MUSCLES.filter(muscle => !['cardio', 'full_body', 'other'].includes(muscle))
/** Each tap makes it one step worse, and the last one clears it. */
function cycleSoreness(muscle: string) {
  const next = (form.soreness[muscle] ?? 0) + 1
  if (next > 3) delete form.soreness[muscle]
  else form.soreness[muscle] = next as Severity
}

const areas = PAIN_AREAS.map(value => ({ value: value as string, label: muscleName(value) }))
const sides: { value: Pain['side'], label: string }[] = [
  { value: null, label: 'No side' }, { value: 'left', label: 'Left' }, { value: 'right', label: 'Right' }, { value: 'both', label: 'Both' },
]
const exercises = computed(() => [
  { value: null as string | null, label: 'No particular exercise' },
  ...data.value?.recentExercises.map(e => ({ value: e.id as string | null, label: e.title })) ?? [],
])
const addPain = () => form.pains.push({ area: 'shoulder', side: null, severity: 1, exerciseId: null })
</script>

<template>
  <PageState v-if="!data" :error="error" :empty="false" />
  <template v-else>
    <div class="flex items-center justify-between gap-2">
      <div>
        <h1 class="text-3xl font-semibold text-highlighted">{{ isToday ? 'Today' : formatDay(date) }}</h1>
        <p class="text-sm text-muted" role="status">
          {{ { idle: 'Fill in what matters. It saves as you go.', saving: 'Saving', saved: 'Saved', failed: 'Not saved' }[state] }}
        </p>
      </div>
      <div class="flex gap-1">
        <UButton :to="linkTo(shiftDay(date, -1))" icon="i-lucide-chevron-left" variant="outline" color="neutral" aria-label="Previous day" />
        <UButton :to="linkTo(shiftDay(date, 1))" :disabled="date >= today()" icon="i-lucide-chevron-right" variant="outline" color="neutral" aria-label="Next day" />
      </div>
    </div>
    <UAlert
      v-if="state === 'failed'" color="error" variant="subtle" icon="i-lucide-triangle-alert" :title="failure ?? 'Not saved'"
      :actions="[{ label: 'Try again', color: 'neutral', variant: 'outline', onClick: () => { save() } }]"
    />

    <div role="group" aria-labelledby="sleep">
      <p id="sleep" class="mb-2 font-medium text-highlighted">Sleep</p>
      <div class="flex items-center gap-3">
        <UButton icon="i-lucide-minus" size="lg" variant="outline" color="neutral" aria-label="Less sleep" @click="changeSleep(-0.5)" />
        <p class="w-24 text-center text-xl text-highlighted" :class="form.sleepHours === null ? 'font-semibold' : 'font-mono font-bold'" aria-live="polite">{{ form.sleepHours === null ? 'Not set' : `${form.sleepHours} h` }}</p>
        <UButton icon="i-lucide-plus" size="lg" variant="outline" color="neutral" aria-label="More sleep" @click="changeSleep(0.5)" />
        <UButton v-if="form.sleepHours !== null" variant="ghost" color="neutral" @click="form.sleepHours = null">Clear</UButton>
      </div>
    </div>
    <ChoiceRow v-model="form.sleepQuality" label="Sleep quality" :options="ratings" low="Poor" high="Great" />
    <ChoiceRow v-model="form.energy" label="Energy" :options="ratings" low="Drained" high="Full" />
    <div role="group" aria-labelledby="scores">
      <p id="scores" class="mb-2 font-medium text-highlighted">Samsung Health scores</p>
      <div class="grid grid-cols-2 gap-3">
        <ScoreField v-model="form.sleepScore" label="Sleep score" />
        <ScoreField v-model="form.energyScore" label="Energy score" />
      </div>
    </div>
    <ChoiceRow v-model="form.temperature" label="Gym temperature" :options="temperatures" />

    <section>
      <h2 class="font-medium text-highlighted">Soreness</h2>
      <p class="mb-2 text-sm text-muted">Tap a muscle again if it’s worse than mild.</p>
      <div class="flex flex-wrap gap-2">
        <UButton
          v-for="muscle in soreMuscles" :key="muscle" color="neutral" :variant="form.soreness[muscle] ? 'solid' : 'outline'" @click="cycleSoreness(muscle)"
        >
          {{ muscleName(muscle) }}<template v-if="form.soreness[muscle]">, {{ SEVERITIES[form.soreness[muscle]!] }}</template>
        </UButton>
      </div>
    </section>

    <section>
      <h2 class="mb-2 font-medium text-highlighted">Pain</h2>
      <ul v-if="form.pains.length" class="mb-3 space-y-3">
        <li v-for="(pain, i) in form.pains" :key="i" class="space-y-3 rounded-lg border border-default p-4">
          <div class="flex gap-2">
            <USelect v-model="pain.area" :items="areas" aria-label="Where it hurts" class="flex-1" />
            <USelect v-model="pain.side" :items="sides" aria-label="Side" class="w-28" />
            <UButton icon="i-lucide-trash-2" variant="ghost" color="neutral" :aria-label="`Remove ${painName(pain).toLowerCase()} pain`" @click="form.pains.splice(i, 1)" />
          </div>
          <div class="flex gap-2" role="group" aria-label="How bad">
            <UButton
              v-for="s in severities" :key="s.value" :label="s.label" color="neutral" block class="flex-1" :variant="pain.severity === s.value ? 'solid' : 'outline'"
              :aria-pressed="pain.severity === s.value" @click="pain.severity = s.value"
            />
          </div>
          <USelectMenu v-model="pain.exerciseId" :items="exercises" value-key="value" aria-label="Exercise that hurt" class="w-full" />
        </li>
      </ul>
      <UButton icon="i-lucide-plus" variant="outline" color="neutral" @click="addPain">Add pain</UButton>
    </section>

    <UFormField label="Notes">
      <UTextarea :model-value="form.notes ?? ''" :rows="2" autoresize maxlength="2000" class="w-full" @update:model-value="form.notes = String($event) || null" />
    </UFormField>

    <section>
      <h2 class="mb-2 font-medium text-highlighted">Machines and attachments</h2>
      <ul v-if="data.exercises.length" class="divide-y divide-default rounded-lg border border-default">
        <li v-for="exercise in data.exercises" :key="`${exercise.workoutId}-${exercise.id}`" class="flex items-center justify-between gap-4 px-4 py-3">
          <div class="min-w-0">
            <p class="text-highlighted">{{ exercise.title }}</p>
            <p v-if="exercise.setup" class="text-sm text-muted">{{ setupName(exercise.setup) }}</p>
          </div>
          <SetupEditor :exercise="exercise" :workout-id="exercise.workoutId" :setup="exercise.setup" :setups="exercise.setups" @saved="refresh()" />
        </li>
      </ul>
      <p v-else class="text-sm text-muted">Your exercises appear here after you save the workout in Hevy. Spotr remembers each setup, so you only change what was different.</p>
    </section>
  </template>
</template>
