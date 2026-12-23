import type { SetView, Trend } from '#shared/types/progress'

/** Formats a YYYY-MM-DD day. The day is already local, so it must not shift again. */
export function formatDay(day: string, withYear = !day.startsWith(String(new Date().getFullYear()))) {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', {
    timeZone: 'UTC', day: 'numeric', month: 'short', ...(withYear && { year: 'numeric' }),
  })
}

export function formatAgo(iso: string) {
  const minutes = Math.round((Date.now() - Date.parse(iso)) / 60_000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.round(minutes / 60)
  return hours < 48 ? `${hours} h ago` : `${Math.round(hours / 24)} days ago`
}

export const formatPercent = (value: number) => `${value > 0 ? '+' : value < 0 ? '−' : ''}${Math.abs(value)}%`

export function formatSet(set: SetView) {
  const work = set.durationSeconds && !set.reps
    ? `${set.durationSeconds} s`
    : set.weightKg ? `${set.weightKg} kg × ${set.reps ?? 0}` : `${set.reps ?? 0} reps`
  return set.rpe === null ? work : `${work} @ ${set.rpe}`
}

export const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`

export function trendReason(trend: Trend) {
  switch (trend.reason) {
    case 'not-measured': return 'Spotr doesn’t measure progress for this type of exercise yet.'
    case 'no-bodyweight': return 'Needs a bodyweight entry in Hevy, because your bodyweight is part of the load.'
    case 'too-few': return 'Needs at least 3 recent sessions in a similar rep range.'
    case 'new-setup': return 'New setup. Needs at least 3 sessions on it to compare.'
    case 'not-recent': return 'Not trained in the last 4 weeks.'
    default: return null
  }
}

export function errorMessage(error: unknown) {
  const data = (error as { data?: { message?: string } } | null)?.data
  return data?.message ?? 'Spotr could not be reached'
}
