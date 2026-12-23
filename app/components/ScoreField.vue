<script setup lang="ts">
/** A typed score from 0 to 100. Anything else isn't saved, and says so. */
defineProps<{ label: string }>()
const model = defineModel<number | null>({ required: true })
const text = ref(model.value === null ? '' : String(model.value))
const invalid = computed(() => text.value !== '' && !(/^\d{1,3}$/.test(text.value) && Number(text.value) <= 100))

function change(value: string) {
  text.value = value.trim()
  model.value = text.value === '' || invalid.value ? null : Number(text.value)
}
</script>

<template>
  <UFormField :label="label" :error="invalid ? 'Enter 0 to 100' : undefined">
    <UInput :model-value="text" inputmode="numeric" autocomplete="off" placeholder="0 to 100" size="lg" class="w-full" :ui="{ base: 'font-mono' }" @update:model-value="change(String($event))" />
  </UFormField>
</template>
