import { and, eq } from 'drizzle-orm'
import type { SetupScope } from '../../shared/types/check-in'
import { exerciseSetups, setupUses, workoutExercises, workouts } from '../db/schema'
import type { Db } from './sync'

export interface SetupUse {
  templateId: string
  workoutId: string | null
  setupId: string
  appliesFrom: Date
  carries: boolean
}

/** The setup a session used: its own, or else the last one that carried on to it. */
export function setupOf(workoutId: string, startTime: Date, uses: SetupUse[]): string | null {
  const own = uses.find(use => use.workoutId === workoutId && !use.carries) ?? uses.find(use => use.workoutId === workoutId)
  if (own) return own.setupId
  let latest: SetupUse | null = null
  for (const use of uses) {
    if (use.carries && use.appliesFrom <= startTime && (!latest || use.appliesFrom > latest.appliesFrom)) latest = use
  }
  return latest?.setupId ?? null
}

export interface SetupInput { machine: string, attachment: string, grip: string, seat: string }

export class SetupError extends Error {}

/** Records what an exercise was done on, for the sessions that `scope` names. */
export async function saveSetup(
  db: Db, templateId: string, workoutId: string, scope: SetupScope, input: SetupInput,
): Promise<void> {
  await db.transaction(async (tx) => {
    const [session] = await tx.select({ startTime: workouts.startTime })
      .from(workoutExercises)
      .innerJoin(workouts, eq(workouts.id, workoutExercises.workoutId))
      .where(and(eq(workoutExercises.templateId, templateId), eq(workoutExercises.workoutId, workoutId)))
      .limit(1)
    if (!session) throw new SetupError('That exercise is not in that workout')

    const uses = await tx.select().from(setupUses).where(eq(setupUses.templateId, templateId))

    if (scope === 'correct') {
      const current = setupOf(workoutId, session.startTime, uses)
      if (!current) throw new SetupError('There is no setup to correct yet')
      const [same] = await tx.select({ id: exerciseSetups.id }).from(exerciseSetups).where(sameSetup(templateId, input))
      if (same && same.id !== current) throw new SetupError('You already have a setup with those details')
      await tx.update(exerciseSetups).set(input).where(eq(exerciseSetups.id, current))
      return
    }
    if (scope === 'all' && uses.length) throw new SetupError('Some sessions already have a setup')

    const [setup] = await tx.insert(exerciseSetups)
      .values({ templateId, ...input })
      .onConflictDoUpdate({
        target: [exerciseSetups.templateId, exerciseSetups.machine, exerciseSetups.attachment, exerciseSetups.grip],
        set: { seat: input.seat },
      })
      .returning({ id: exerciseSetups.id })
    const carries = scope !== 'once'
    // A one-off use leaves the setup that carries on alone. A new one that carries on replaces both.
    await tx.delete(setupUses).where(and(
      eq(setupUses.templateId, templateId),
      eq(setupUses.workoutId, workoutId),
      carries ? undefined : eq(setupUses.carries, false),
    ))
    const use = { workoutId: scope === 'all' ? null : workoutId, setupId: setup!.id }
    await tx.insert(setupUses)
      .values({ templateId, appliesFrom: scope === 'all' ? new Date(0) : session.startTime, carries, ...use })
      .onConflictDoUpdate({ target: [setupUses.templateId, setupUses.appliesFrom, setupUses.carries], set: use })
  })
}

const sameSetup = (templateId: string, { machine, attachment, grip }: SetupInput) => and(
  eq(exerciseSetups.templateId, templateId),
  eq(exerciseSetups.machine, machine),
  eq(exerciseSetups.attachment, attachment),
  eq(exerciseSetups.grip, grip),
)
