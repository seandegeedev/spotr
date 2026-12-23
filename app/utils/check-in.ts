import type { CheckIn, Pain } from '#shared/types/check-in'

export const today = () => new Date().toLocaleDateString('en-CA')

export function shiftDay(day: string, by: number) {
  return new Date(Date.parse(`${day}T00:00:00Z`) + by * 86_400_000).toISOString().slice(0, 10)
}

export const painName = ({ area, side }: Pick<Pain, 'area' | 'side'>) =>
  muscleName([side, area].filter(Boolean).join(' '))

/** What in a check-in could have affected an exercise, in a few words. */
export function describeCheckIn(checkIn: CheckIn, exercise: { id: string, muscles: string[] }): string {
  const { sleepHours, sleepQuality, energy, sleepScore, energyScore, temperature, soreness, pains } = checkIn
  const parts = [
    sleepHours !== null && `slept ${sleepHours} h`,
    sleepQuality !== null && sleepQuality <= 2 && 'poor sleep quality',
    sleepScore !== null && `sleep score ${sleepScore}`,
    energy !== null && `energy ${energy} of 5`,
    energyScore !== null && `energy score ${energyScore}`,
    temperature && temperature !== 'comfortable' && `${temperature} gym`,
    ...exercise.muscles.flatMap(muscle => soreness[muscle] ? [`${SEVERITIES[soreness[muscle]]} ${muscleName(muscle).toLowerCase()} soreness`] : []),
    ...pains.filter(pain => !pain.exerciseId || pain.exerciseId === exercise.id)
      .map(pain => `${SEVERITIES[pain.severity]} ${painName(pain).toLowerCase()} pain`),
  ].filter(part => typeof part === 'string')
  const text = parts.join(', ')
  return text.charAt(0).toUpperCase() + text.slice(1)
}
