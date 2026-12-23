import type { Setup } from '../types/check-in'

export const PAIN_AREAS = [
  'neck', 'shoulder', 'elbow', 'wrist', 'hand', 'upper_back', 'lower_back', 'chest', 'hip', 'knee', 'ankle', 'foot',
] as const

export const SEVERITIES = { 1: 'mild', 2: 'moderate', 3: 'severe' } as const

export const setupName = (setup: Setup) =>
  [setup.machine, setup.attachment, setup.grip, setup.seat && `seat ${setup.seat}`].filter(Boolean).join(', ')
