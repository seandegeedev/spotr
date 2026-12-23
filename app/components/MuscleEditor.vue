<script setup lang="ts">
import type { ExerciseDetail } from '#shared/types/progress'

const props = defineProps<{ exercise: ExerciseDetail }>()
const emit = defineEmits<{ saved: [] }>()

const open = ref(false)
const primary = ref('')
const secondary = ref<string[]>([])
const saving = ref(false)
const failure = ref<string | null>(null)
watch(open, () => {
  primary.value = props.exercise.primaryMuscle
  secondary.value = [...props.exercise.secondaryMuscles]
  failure.value = null
})
const items = MUSCLES.map(value => ({ value: value as string, label: muscleName(value) }))
const names = (muscles: string[]) => muscles.length ? muscles.map(muscleName).join(', ') : 'None'

async function save(reset: boolean) {
  saving.value = true
  failure.value = null
  const url = `/api/exercises/${encodeURIComponent(props.exercise.id)}/muscles`
  try {
    if (reset) await $fetch(url, { method: 'DELETE' })
    else await $fetch(url, { method: 'PUT', body: { primary: primary.value, secondary: secondary.value } })
    open.value = false
    emit('saved')
  }
  catch (error) {
    failure.value = errorMessage(error)
  }
  finally {
    saving.value = false
  }
}
</script>

<template>
  <div class="flex items-start justify-between gap-4 rounded-lg border border-default p-4">
    <dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
      <dt class="text-muted">Main muscle</dt>
      <dd>{{ muscleName(exercise.primaryMuscle) }}</dd>
      <dt class="text-muted">Also trains</dt>
      <dd>{{ names(exercise.secondaryMuscles) }}</dd>
    </dl>
    <UModal v-model:open="open" title="Muscles trained" description="This changes how sets are counted in Spotr. Hevy stays as it is.">
      <UButton variant="outline" color="neutral" size="sm">Edit</UButton>
      <template #body>
        <div class="space-y-4">
          <UFormField label="Main muscle">
            <USelectMenu v-model="primary" :items="items" value-key="value" class="w-full" />
          </UFormField>
          <UFormField label="Also trains" help="Each set counts as half for these.">
            <USelectMenu v-model="secondary" :items="items" value-key="value" multiple class="w-full" />
          </UFormField>
          <UAlert v-if="failure" color="error" variant="subtle" :title="failure" />
        </div>
      </template>
      <template #footer>
        <UButton :loading="saving" @click="save(false)">Save</UButton>
        <UButton v-if="exercise.musclesEdited" variant="ghost" color="neutral" :disabled="saving" @click="save(true)">Use Hevy’s muscles</UButton>
      </template>
    </UModal>
  </div>
</template>
