<script setup lang="ts">
definePageMeta({ layout: false })
const { error } = useRoute().query
const messages: Record<string, string> = {
  account: 'That GitHub account doesn’t have access.',
  github: 'GitHub sign-in didn’t finish. Try again.',
}
const message = messages[String(error)]
const dev = import.meta.dev
</script>

<template>
  <main class="flex min-h-dvh flex-col items-center justify-center gap-6 px-4">
    <h1 class="text-3xl font-semibold text-highlighted">Spotr</h1>
    <UAlert v-if="message" color="error" variant="subtle" :title="message" class="max-w-sm" />
    <UButton to="/auth/github" external icon="i-lucide-log-in" size="lg">Sign in with GitHub</UButton>
    <UButton v-if="dev" to="/auth/dev" external variant="ghost" color="neutral">Sign in for development</UButton>
  </main>
</template>
