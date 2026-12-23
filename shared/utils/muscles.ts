/** The muscle groups Hevy uses. */
export const MUSCLES = [
  'abdominals', 'abductors', 'adductors', 'biceps', 'calves', 'cardio', 'chest', 'forearms', 'full_body', 'glutes',
  'hamstrings', 'lats', 'lower_back', 'neck', 'other', 'quadriceps', 'shoulders', 'traps', 'triceps', 'upper_back',
] as const

export const muscleName = (muscle: string) => {
  const words = muscle.replaceAll('_', ' ')
  return words.charAt(0).toUpperCase() + words.slice(1)
}
