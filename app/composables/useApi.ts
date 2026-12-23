/** Fetches progress data with days and weeks in this device's time zone. */
export function useApi<T>(path: string) {
  const { timeZone } = Intl.DateTimeFormat().resolvedOptions()
  return useFetch<T>(path, { query: { tz: timeZone }, key: path })
}
