/** Tracks an element's width, so charts keep their text size on every screen. */
export function useChartSize(element: Ref<HTMLElement | null>) {
  const width = ref(0)
  let observer: ResizeObserver | undefined
  onMounted(() => {
    observer = new ResizeObserver(([entry]) => width.value = entry!.contentRect.width)
    if (element.value) observer.observe(element.value)
  })
  onBeforeUnmount(() => observer?.disconnect())
  return width
}
