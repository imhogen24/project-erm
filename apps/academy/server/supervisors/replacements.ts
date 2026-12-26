import type { Transaction } from "@imhogen/engine/audit"
import type { TransactionContext } from "@imhogen/engine/context"
import type { Reader } from "@imhogen/engine/permissions"
import { systemActor } from "@imhogen/engine/system"
import { and, eq, inArray } from "drizzle-orm"

import {
  projectDetails,
  projects,
  supervisorReplacements,
  type SupervisorReplacement,
  type SupervisorRequest,
} from "@/db/schema"
import type { ReplacementReason } from "@/db/supervisor-lists"

// The rows of supervisor_replacements and how one moves. A project has one open
// replacement at most: `choosing` while somebody must be chosen, `invited` while
// the chosen person has not answered. Every function that changes one needs the
// project locked (lockProject).

export const isOpenReplacement = inArray(supervisorReplacements.status, [
  "choosing",
  "invited",
])

export async function openReplacementOf(
  database: Reader,
  projectId: string
): Promise<SupervisorReplacement | undefined> {
  const [open] = await database
    .select()
    .from(supervisorReplacements)
    .where(
      and(eq(supervisorReplacements.projectId, projectId), isOpenReplacement)
    )

  return open
}

// The request of the person a replacement is about now: the last one chosen, or
// until then the supervisor who is replaced.
export const requestShownFor = ({
  newRequestId,
  oldRequestId,
}: Pick<SupervisorReplacement, "newRequestId" | "oldRequestId">) =>
  newRequestId ?? oldRequestId

// Opens a replacement, for somebody to be chosen, in the caller's transaction.
// The database refuses a second open one.
//
// It does not check that the actor may open it: whoever calls it does.
export async function openReplacement(
  { transaction, actor }: TransactionContext,
  {
    projectId,
    oldRequestId,
    reason,
    details,
    now,
  }: {
    projectId: string
    oldRequestId: string
    reason: ReplacementReason
    // Left out only when the app opens it.
    details?: string
    now: Date
  }
): Promise<SupervisorReplacement> {
  const [opened] = await transaction
    .insert(supervisorReplacements)
    .values({
      projectId,
      oldRequestId,
      reason,
      details,
      openedBy: actor,
      openedAt: now,
    })
    .returning()

  return opened!
}

type Move = Partial<
  Pick<SupervisorReplacement, "status" | "newRequestId" | "endedAt">
>

async function move(
  transaction: Transaction,
  projectId: string,
  set: Move
): Promise<SupervisorReplacement | undefined> {
  const [moved] = await transaction
    .update(supervisorReplacements)
    .set(set)
    .where(
      and(eq(supervisorReplacements.projectId, projectId), isOpenReplacement)
    )
    .returning()

  return moved
}

// Somebody was chosen: the open replacement waits for their answer.
export const waitForChosen = (
  transaction: Transaction,
  { projectId, id: newRequestId }: SupervisorRequest
) => move(transaction, projectId, { status: "invited", newRequestId })

// The chosen person cannot or will not: somebody else must be chosen. Nothing
// when no replacement is open.
export const chooseAgain = (transaction: Transaction, projectId: string) =>
  move(transaction, projectId, { status: "choosing" })

// The chosen person accepted. Nothing when no replacement is open.
export const completeReplacement = (
  transaction: Transaction,
  projectId: string,
  now: Date
) => move(transaction, projectId, { status: "done", endedAt: now })

// The project closes, so nobody is needed any more.
export const endReplacement = (
  transaction: Transaction,
  projectId: string,
  now: Date
) => move(transaction, projectId, { status: "ended", endedAt: now })

// Leaves a replacement to be chosen once the student rule refused a supervisor,
// so the project's contact or IMHOGEN chooses the next one and not the leader:
// the open one goes back, or the System opens one. Returns whether it did. Before
// the first phase opens, and on a closed project, there is nothing to replace.
export async function chooseAfterRefusal(
  transaction: Transaction,
  { projectId, id: oldRequestId }: SupervisorRequest,
  now: Date
): Promise<boolean> {
  const [project] = await transaction
    .select({
      status: projects.status,
      firstReadyAt: projectDetails.firstReadyAt,
    })
    .from(projects)
    .innerJoin(projectDetails, eq(projectDetails.projectId, projects.id))
    .where(eq(projects.id, projectId))

  if (project?.status !== "active" || !project.firstReadyAt) {
    return false
  }

  if (!(await chooseAgain(transaction, projectId))) {
    await openReplacement(
      { transaction, actor: systemActor },
      { projectId, oldRequestId, reason: "cannot_supervise", now }
    )
  }

  return true
}
