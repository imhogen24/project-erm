import type { TransactionContext } from "../context"
import { eq } from "drizzle-orm"

import { projects } from "../db/schema"
import type { PendingEmail } from "../notifications/raise"
import { systemActor } from "../system/system"
import { tools } from "../tools/registry"
import { ToolNotAvailableError } from "../workflow/workflow"
import { latestRun, nextRunStart } from "./runs"
import { askOnStart } from "./ask-signatures"
import { createRecordIn } from "./create-record"
import type { ToolRecord } from "./record"

// Starts the next run of an inspection, such as D9.2's Run 2 once a rework
// order for one of its NCRs locks, on the last run's answers for the QA
// Officer to check again, and tells them. Refused while a run is still
// open, or before any has locked.
export async function unsafeStartNextRun(call: {
  ctx: Pick<TransactionContext, "transaction">
  input: { projectId: string; toolId: string }
}): Promise<{ record: ToolRecord; emails: PendingEmail[] }>

// With `unlessOpen`, a run still open is left to re-check the line instead,
// decided under the same lock, so two rework orders locking at once start
// one run between them.
export async function unsafeStartNextRun(call: {
  ctx: Pick<TransactionContext, "transaction">
  input: { projectId: string; toolId: string; unlessOpen: true }
}): Promise<{ record: ToolRecord; emails: PendingEmail[] } | undefined>

export async function unsafeStartNextRun({
  ctx: { transaction },
  input: { projectId, toolId, unlessOpen },
}: {
  ctx: Pick<TransactionContext, "transaction">
  input: { projectId: string; toolId: string; unlessOpen?: true }
}): Promise<{ record: ToolRecord; emails: PendingEmail[] } | undefined> {
  // Two rework orders locking at once wait on each other here, so only one
  // starts the run; the other finds it open. The lock records being created
  // take does not wait on it.
  await transaction
    .select({ id: projects.id })
    .from(projects)
    .where(eq(projects.id, projectId))
    .for("no key update")

  const last = await latestRun(transaction, projectId, toolId)

  if (!tools.getTool(toolId)?.manyRecords?.runs) {
    throw new ToolNotAvailableError(`${toolId} does not run in runs`)
  }

  if (last?.state !== "locked" && unlessOpen && last) {
    return undefined
  }

  if (last?.state !== "locked") {
    throw new ToolNotAvailableError(
      last
        ? `Run ${last.cycle} of ${toolId} is still open`
        : `${toolId} has no locked run yet`
    )
  }

  const record = await createRecordIn({
    ctx: { transaction, actor: systemActor },
    input: {
      projectId,
      toolId,
      payload: nextRunStart(toolId, last.payload),
    },
  })

  return {
    record,
    emails: await askOnStart(transaction, systemActor, record),
  }
}
