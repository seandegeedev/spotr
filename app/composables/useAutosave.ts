/**
 * Saves a form shortly after each change, one request at a time, and always
 * ends on the latest version. Also saves on leaving the page or the app.
 */
export function useAutosave<T extends object>(form: T, send: (value: T) => Promise<unknown>) {
  const state = ref<'idle' | 'saving' | 'saved' | 'failed'>('idle')
  const failure = ref<string | null>(null)
  let changed = false
  let timer: ReturnType<typeof setTimeout> | undefined
  let running: Promise<void> | undefined

  async function run() {
    while (changed) {
      changed = false
      state.value = 'saving'
      try {
        await send(toRaw(form))
        state.value = 'saved'
      }
      catch (error) {
        changed = true
        failure.value = errorMessage(error)
        state.value = 'failed'
        return
      }
    }
  }
  function save() {
    clearTimeout(timer)
    return running ??= run().finally(() => running = undefined)
  }

  watch(form, () => {
    changed = true
    clearTimeout(timer)
    timer = setTimeout(save, 600)
  }, { deep: true })

  const whenHidden = () => {
    if (document.visibilityState === 'hidden') save()
  }
  onMounted(() => document.addEventListener('visibilitychange', whenHidden))
  onBeforeUnmount(() => document.removeEventListener('visibilitychange', whenHidden))
  onBeforeRouteLeave(async () => {
    await save()
    if (state.value === 'failed') return window.confirm('Your check-in isn’t saved yet. Leave anyway?')
  })
  return { state, failure, save }
}
