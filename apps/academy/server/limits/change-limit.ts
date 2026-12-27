import { writeAudit } from "@imhogen/engine/audit"
import type { ActionContext } from "@imhogen/engine/context"
import { EngineError } from "@imhogen/engine/errors"

import { projectLimits } from "@/db/schema"
import {
  limitFieldsOf,
  limitsOfRoute,
  withUnit,
  type LimitFields,
} from "@/lib/project-limits"
import { limitsPath } from "@/lib/project-paths"
import { assertSupervises } from "@/server/phases/supervises"
import { studentsOn } from "@/server/projects/project-people"
import { tellPeople } from "@/server/projects/tell-people"
import { changeProject } from "@/server/projects/with-project"
import { invalidInput } from "@/server/workspaces/workspace-errors"

import { limitsNow } from "./read-limits"

// Sets one of the project's limits, with the reason the team reads. Only the
// confirmed supervisor, at any time while the project is active. A phase that is
// approved keeps the values it was approved with.
export async function changeLimit({
  ctx,
  input: { projectId, limit: key, ...input },
  now = new Date(),
}: {
  ctx: ActionContext
  input: LimitFields & { projectId: string; limit: string }
  now?: Date
}): Promise<void> {
  await changeProject({ ctx, projectId }, async (inside) => {
    const { transaction, actor, project } = inside

    await assertSupervises(inside)

    const limit = limitsOfRoute(project.serviceTrack).find(
      (each) => each.key === key
    )

    if (!limit) {
      throw new EngineError("INVALID_INPUT", "This project has no such limit.")
    }

    const parsed = limitFieldsOf(limit.key).safeParse(input)

    if (!parsed.success) {
      throw invalidInput(parsed.error)
    }

    const { value, reason } = parsed.data
    const { [limit.key]: before } = await limitsNow(transaction, projectId)
    const set = { value, changedBy: actor, changedAt: now }

    await transaction
      .insert(projectLimits)
      .values({ projectId, limit: limit.key, ...set })
      .onConflictDoUpdate({
        target: [projectLimits.projectId, projectLimits.limit],
        set,
      })
    await writeAudit(
      transaction,
      { recordId: null, projectId, actor, action: "updated", reason },
      [{ field: `limit.${limit.key}`, oldValue: before, newValue: value }]
    )
    await tellPeople(
      { transaction, actor, projectId },
      {
        to: await studentsOn(transaction, projectId),
        kind: "limit_changed",
        title: `${limit.name} is now ${withUnit(limit, value)}`,
        text: `${project.name}: ${reason}`,
        path: limitsPath(projectId),
      }
    )
  })
}
