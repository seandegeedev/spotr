<script setup lang="ts" generic="T extends string | number">
/** A row of buttons for one answer. Tapping the chosen one clears it. */
const props = defineProps<{ label: string, options: { value: T, label: string }[], low?: string, high?: string }>()
const model = defineModel<T | null>({ required: true })
const id = useId()
const toggle = (value: T) => model.value = model.value === value ? null : value
</script>

<template>
  <div role="group" :aria-labelledby="id">
    <p :id="id" class="mb-2 font-medium text-highlighted">{{ props.label }}</p>
    <div class="flex gap-2">
      <UButton
        v-for="option in options" :key="option.value" :label="option.label" size="lg" color="neutral" block class="flex-1"
        :variant="model === option.value ? 'solid' : 'outline'" :aria-pressed="model === option.value" @click="toggle(option.value)"
      />
    </div>
    <p v-if="low" class="mt-1 flex justify-between text-sm text-muted"><span>{{ low }}</span><span>{{ high }}</span></p>
  </div>
</template>
