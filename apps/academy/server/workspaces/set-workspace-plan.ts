import { isDeepStrictEqual } from "node:util"

import type { ActionContext } from "@imhogen/engine/context"
import { eq } from "drizzle-orm"
import { z } from "zod"

import {
  ownLimitsSchema,
  planKeys,
  type OwnLimits,
  type PlanKey,
} from "@/db/plans"
import { workspaceLog, workspaces, type Workspace } from "@/db/schema"

import { invalidInput, workspaceNotFound } from "./workspace-errors"

const inputSchema = z.object({
  workspaceId: z.string(),
  plan: z.enum(planKeys, "There is no such plan."),
  endsOn: z.iso.date("The plan's end date is not a date.").nullable(),
  ownLimits: ownLimitsSchema.optional(),
})

// Puts a workspace on a plan until the end of a day (YYYY-MM-DD), or for good
// with null. `ownLimits` replaces the workspace's own limits; left out, they
// stay as they are. The plan and the own limits each get a log line, and only
// when they changed.
//
// It does not check that the actor may change the plan: whoever calls it does,
// as a payment will. Never pass it a request as it came.
export async function setWorkspacePlan({
  ctx: { database, actor },
  input,
}: {
  ctx: ActionContext
  input: {
    workspaceId: string
    plan: PlanKey
    endsOn: string | null
    ownLimits?: OwnLimits
  }
}): Promise<Workspace> {
  const parsed = inputSchema.safeParse(input)

  if (!parsed.success) {
    throw invalidInput(parsed.error)
  }

  const { workspaceId, plan, endsOn, ownLimits } = parsed.data

  return database.transaction(async (transaction) => {
    const [current] = await transaction
      .select()
      .from(workspaces)
      .where(eq(workspaces.id, workspaceId))
      .for("no key update")

    if (!current) {
      throw workspaceNotFound()
    }

    const planChanged = current.plan !== plan || current.planEndsOn !== endsOn

    const ownLimitsChanged =
      ownLimits !== undefined &&
      !isDeepStrictEqual(current.ownLimits, ownLimits)

    if (!planChanged && !ownLimitsChanged) {
      return current
    }

    const [updated] = await transaction
      .update(workspaces)
      .set({ plan, planEndsOn: endsOn, ownLimits })
      .where(eq(workspaces.id, workspaceId))
      .returning()

    if (planChanged) {
      await transaction.insert(workspaceLog).values({
        workspaceId,
        actorId: actor,
        action: "plan_changed",
        oldValue: { plan: current.plan, endsOn: current.planEndsOn },
        newValue: { plan, endsOn },
      })
    }

    if (ownLimitsChanged) {
      await transaction.insert(workspaceLog).values({
        workspaceId,
        actorId: actor,
        action: "own_limits_changed",
        oldValue: current.ownLimits,
        newValue: updated!.ownLimits,
      })
    }

    return updated!
  })
}
