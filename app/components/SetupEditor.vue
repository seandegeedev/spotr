<script setup lang="ts">
import type { Setup, SetupScope } from '#shared/types/check-in'

const props = defineProps<{
  exercise: { id: string, title: string }
  workoutId: string
  setup: Setup | null
  setups: Setup[]
}>()
const emit = defineEmits<{ saved: [] }>()

const open = ref(false)
const form = reactive({ machine: '', attachment: '', grip: '', seat: '' })
const scope = ref<SetupScope>('onward')
const saving = ref(false)
const failure = ref<string | null>(null)

const fill = ({ machine, attachment, grip, seat }: Setup) => Object.assign(form, { machine, attachment, grip, seat })
watch(open, () => {
  if (props.setup) fill(props.setup)
  scope.value = scopes.value[0]!.value
  failure.value = null
})

const scopes = computed(() => props.setups.length
  ? [
      { value: 'onward' as const, label: 'From this session on' },
      { value: 'once' as const, label: 'This session only' },
      ...(props.setup ? [{ value: 'correct' as const, label: 'No change, just correct the details' }] : []),
    ]
  : [
      { value: 'all' as const, label: 'All sessions, past and future' },
      { value: 'onward' as const, label: 'From this session on' },
    ])
const others = computed(() => props.setups.filter(s => s.id !== props.setup?.id))
const empty = computed(() => !Object.values(form).some(value => value.trim()))

async function save() {
  saving.value = true
  failure.value = null
  try {
    await $fetch(`/api/exercises/${encodeURIComponent(props.exercise.id)}/setup`, {
      method: 'PUT', body: { workoutId: props.workoutId, scope: scope.value, setup: { ...form } },
    })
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
  <UModal v-model:open="open" :title="exercise.title" description="Sessions are compared only when machine, attachment and grip are the same.">
    <UButton variant="outline" color="neutral" size="sm" class="shrink-0 whitespace-nowrap" :aria-label="`${setup ? 'Change' : 'Add'} setup for ${exercise.title}`">{{ setup ? 'Change' : 'Add setup' }}</UButton>
    <template #body>
      <form id="setup" class="space-y-4" @submit.prevent="save">
        <div v-if="others.length" class="flex flex-wrap gap-2">
          <UButton v-for="s in others" :key="s.id" size="sm" variant="soft" color="neutral" :label="setupName(s)" @click="fill(s)" />
        </div>
        <div class="grid gap-4 sm:grid-cols-2">
          <UFormField label="Machine"><UInput v-model="form.machine" maxlength="60" placeholder="Brand or location" class="w-full" /></UFormField>
          <UFormField label="Attachment"><UInput v-model="form.attachment" maxlength="60" placeholder="Rope, V-bar" class="w-full" /></UFormField>
          <UFormField label="Grip"><UInput v-model="form.grip" maxlength="60" placeholder="Wide, neutral" class="w-full" /></UFormField>
          <UFormField label="Seat"><UInput v-model="form.seat" maxlength="60" placeholder="4" class="w-full" /></UFormField>
        </div>
        <URadioGroup v-model="scope" legend="Applies to" :items="scopes" />
        <UAlert v-if="failure" color="error" variant="subtle" :title="failure" />
      </form>
    </template>
    <template #footer>
      <UButton type="submit" form="setup" :loading="saving" :disabled="empty">Save</UButton>
    </template>
  </UModal>
</template>
