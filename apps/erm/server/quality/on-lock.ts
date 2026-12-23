import type { Transaction } from "@imhogen/engine/audit"
import {
  notifyRaised,
  type PendingEmail,
} from "@imhogen/engine/notifications/raise"
import { createRecordIn } from "@imhogen/engine/records/create-record"
import { type ToolRecord } from "@imhogen/engine/records/record"
import { unsafeStartNextRun } from "@imhogen/engine/records/start-next-run"
import { systemActor } from "@imhogen/engine/system"
import { tools } from "@imhogen/engine/tools/registry"

import { NCR } from "@/lib/ncr"
import { REWORK_ORDER, YES } from "@/lib/rework-order"
import { ncrStarts } from "@/server/quality/ncrs"
import { failedToolOf, reworkStart } from "@/server/quality/rework"

// What the lock of an inspection run, an NCR or a rework order starts:
// NCRs for a run's failed lines, a rework order for an NCR's fix, and the
// next run once the rework is ready for testing. Returns the emails raised.
export async function qualityOnLock(
  transaction: Transaction,
  record: ToolRecord
): Promise<PendingEmail[]> {
  await raiseNcrs(transaction, record)
  await raiseReworkOrder(transaction, record)

  return retestAfterRework(transaction, record)
}

// One D9.5 NCR for each failed line of an inspection run as it locks, each
// numbered and filled from its line, and the QA Officer told of each.
async function raiseNcrs(transaction: Transaction, run: ToolRecord) {
  if (!tools.getTool(run.toolId)?.manyRecords?.runs) {
    return
  }

  for (const start of await ncrStarts(transaction, run)) {
    const ncr = await createRecordIn({
      ctx: { transaction, actor: systemActor },
      input: {
        projectId: run.projectId,
        toolId: NCR,
        payload: start.payload,
        systemValues: start.systemValues,
      },
    })

    await notifyRaised(
      transaction,
      systemActor,
      ncr,
      `${String(ncr.payload.ncrNumber)} raised from ${String(start.systemValues.failedRef)}: describe the defect and submit it`
    )
  }
}

// The D9.6 rework order a D9.5 NCR starts as it locks with a fix decision,
// and the Workshop Supervisor told of it.
async function raiseReworkOrder(transaction: Transaction, ncr: ToolRecord) {
  if (ncr.toolId !== NCR) {
    return
  }

  const start = await reworkStart(transaction, ncr)

  if (!start) {
    return
  }

  const order = await createRecordIn({
    ctx: { transaction, actor: systemActor },
    input: {
      projectId: ncr.projectId,
      toolId: REWORK_ORDER,
      payload: start.payload,
      systemValues: start.systemValues,
    },
  })

  await notifyRaised(
    transaction,
    systemActor,
    order,
    `fix the part ${String(start.systemValues.ncrNumber)} names, then sign off and submit`
  )
}

// The next run of the inspection a D9.6 rework order sends the part back
// to, as it locks with 4.0 Yes, and the QA Officer told of it. A run of
// that inspection still open re-checks the line instead.
async function retestAfterRework(
  transaction: Transaction,
  order: ToolRecord
): Promise<PendingEmail[]> {
  if (order.toolId !== REWORK_ORDER || order.payload.readyForTesting !== YES) {
    return []
  }

  const toolId = await failedToolOf(transaction, order.projectId, order.payload)

  const started =
    toolId &&
    (await unsafeStartNextRun({
      ctx: { transaction },
      input: { projectId: order.projectId, toolId, unlessOpen: true },
    }))

  if (!started) {
    return []
  }

  const { record, emails } = started

  await notifyRaised(
    transaction,
    systemActor,
    record,
    `Run ${record.cycle} is open to check the part ${String(order.payload.ncrNumber)} reworked`,
    `${toolId} Run ${record.cycle} is open`
  )

  return emails
}
