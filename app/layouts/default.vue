<script setup lang="ts">
const links = [
  { to: '/', label: 'Progress', icon: 'i-lucide-trending-up' },
  { to: '/check-in', label: 'Check-in', icon: 'i-lucide-clipboard-check' },
  { to: '/exercises', label: 'Exercises', icon: 'i-lucide-dumbbell' },
  { to: '/body', label: 'Body', icon: 'i-lucide-ruler' },
]
const route = useRoute()
const isActive = (to: string) => to === '/'
  ? route.path === '/' || route.path.startsWith('/muscles')
  : route.path.startsWith(to)

const { clear } = useUserSession()
async function signOut() {
  await clear()
  // A full reload also drops the training data held in memory.
  window.location.assign('/login')
}

const { status, failure, sync } = useSync()
const whenVisible = () => {
  if (document.visibilityState === 'visible') sync()
}
onMounted(() => {
  sync()
  // An installed app is resumed far more often than it is opened.
  document.addEventListener('visibilitychange', whenVisible)
})
onBeforeUnmount(() => document.removeEventListener('visibilitychange', whenVisible))
</script>

<template>
  <div class="min-h-dvh pb-20 sm:pb-8">
    <header class="border-b border-default pt-[env(safe-area-inset-top)]">
      <div class="mx-auto flex h-14 max-w-4xl items-center gap-6 px-4">
        <NuxtLink to="/" class="font-semibold text-highlighted">Spotr</NuxtLink>
        <nav class="hidden gap-1 sm:flex" aria-label="Main">
          <UButton
            v-for="link in links" :key="link.to" :to="link.to" :label="link.label" size="sm" color="neutral"
            :variant="isActive(link.to) ? 'soft' : 'ghost'"
          />
        </nav>
        <div class="ml-auto flex items-center gap-1">
          <SyncStatus />
          <UButton icon="i-lucide-log-out" variant="ghost" color="neutral" size="sm" aria-label="Sign out" @click="signOut" />
        </div>
      </div>
    </header>
    <main class="mx-auto max-w-4xl space-y-8 px-4 py-6">
      <UAlert v-if="failure" color="error" variant="subtle" icon="i-lucide-triangle-alert" title="Spotr couldn’t check Hevy" :description="`${failure}. What you see may be out of date.`" />
      <UAlert
        v-else-if="status?.webhook === 'missed'" color="warning" variant="subtle" icon="i-lucide-triangle-alert" title="Hevy has stopped notifying Spotr"
        description="New workouts still arrive with the hourly check. Add the webhook again in Hevy’s developer settings to get them straight away."
      />
      <slot />
    </main>
    <nav class="fixed inset-x-0 bottom-0 z-20 flex border-t border-default bg-default pb-[env(safe-area-inset-bottom)] sm:hidden" aria-label="Main">
      <NuxtLink
        v-for="link in links" :key="link.to" :to="link.to" class="flex flex-1 flex-col items-center gap-0.5 py-2 text-xs"
        :class="isActive(link.to) ? 'font-medium text-highlighted' : 'text-muted'" :aria-current="isActive(link.to) ? 'page' : undefined"
      >
        <UIcon :name="link.icon" class="size-5" />
        {{ link.label }}
      </NuxtLink>
    </nav>
  </div>
</template>
