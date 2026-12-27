import type { ActionContext } from "@imhogen/engine/context"

import type { MeetingMinutes } from "@/db/schema"
import type { Doer, Standing } from "@/lib/minutes/steps"
import { changeProject } from "@/server/projects/with-project"

import {
  doerOf,
  holdPhases,
  minutesOf,
  openMinutes,
  standingOf,
  type InMinutes,
} from "./access"
import { supervisesNow } from "./sign-offs"

export type OneMinutes = { projectId: string; minutesId: string }

export type InFinal = InMinutes & {
  minutes: MeetingMinutes
  doer: Doer
  standing: Standing
}

// The gate for what makes minutes final and for all that can still change after. The
// project is locked, then the supervisor's request, the phases and the minutes, so two
// people do one after the other, and the second is told. What each may do is asked of
// lib/minutes/steps.ts by the caller.
export async function changeFinal<Result>(
  {
    ctx,
    input: { projectId, minutesId },
  }: { ctx: ActionContext; input: OneMinutes },
  change: (inside: InFinal) => Promise<Result>
): Promise<Result> {
  return changeProject({ ctx, projectId }, async (project) => {
    const { transaction, actor } = project
    // Whoever is the confirmed supervisor stays so until the end (assertSupervises).
    const supervises = await supervisesNow(project)

    await holdPhases(transaction, projectId)

    const opened = {
      ...(await openMinutes({
        ctx: { database: transaction, actor },
        projectId,
      })),
      supervises,
    }

    const minutes = await minutesOf(transaction, opened, minutesId, {
      hold: true,
    })

    return change({
      ...opened,
      transaction,
      actor,
      minutes,
      doer: doerOf(opened, actor),
      standing: standingOf(opened, minutes),
    })
  })
}
