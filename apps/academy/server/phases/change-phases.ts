import { writeAudit, type Transaction } from "@imhogen/engine/audit"
import { eq } from "drizzle-orm"

import { projectPhases } from "@/db/schema"
import type { Workbook } from "@/db/workbook-list"

type InProject = { transaction: Transaction; actor: string; projectId: string }

// Opens a phase of a project, inside the caller's transaction. One that is there
// already is left as it is. The caller has the project locked.
export async function openPhase(
  { transaction, actor, projectId }: InProject,
  { workbook, now }: { workbook: Workbook; now: Date }
): Promise<void> {
  const opened = await transaction
    .insert(projectPhases)
    .values({ projectId, workbook, openedAt: now })
    .onConflictDoNothing()
    .returning({ state: projectPhases.state })

  await writeAudit(
    transaction,
    { recordId: null, projectId, actor, action: "updated" },
    opened.map(({ state }) => ({
      field: `phase.${workbook}`,
      oldValue: null,
      newValue: state,
    }))
  )
}

// Takes the project's phases away, when the team changes the route before the
// first one was submitted. Their drafts stay, and are there again once the same
// phase opens. The caller has the project locked.
export async function takeAwayPhases(
  { transaction, actor, projectId }: InProject,
  reason: string
): Promise<void> {
  const taken = await transaction
    .delete(projectPhases)
    .where(eq(projectPhases.projectId, projectId))
    .returning({
      workbook: projectPhases.workbook,
      state: projectPhases.state,
    })

  await writeAudit(
    transaction,
    { recordId: null, projectId, actor, action: "updated", reason },
    taken.map(({ workbook, state }) => ({
      field: `phase.${workbook}`,
      oldValue: state,
      newValue: null,
    }))
  )
}
