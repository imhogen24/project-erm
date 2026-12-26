import type { ActionContext } from "../context"
import { eq } from "drizzle-orm"

import { toolRecords } from "../db/schema"
import {
  payloadChanges,
  stateChange,
  writeAudit,
  type Transaction,
} from "../audit/audit"
import {
  clearSignatureNeeded,
  notifyRolesSentBack,
  notifySentBack,
  type PendingEmail,
} from "../notifications/raise"
import { assertProjectActive } from "../projects/projects"
import { tools } from "../tools/registry"
import { answersSendBack } from "../fields/send-back"
import { decisionValues } from "./decision"
import { recordHooks } from "./hooks"
import { assertDecided } from "./decided"
import { move } from "./move-record"
import {
  type ToolRecord,
  columns,
  nextUpdatedAt,
  assertMay,
  unsafeLockRecord,
  unsafeLoadRecord,
} from "./record"
import {
  InvalidTransitionError,
  SelfApprovalError,
  SendBackReasonError,
} from "./record-errors"

// Makes a submitted record the caller has locked a draft again, with the reason
// on its audit line. It tells nobody.
export async function returnToDraft(
  transaction: Transaction,
  actor: string,
  current: ToolRecord,
  said: string,
  at?: Date
): Promise<ToolRecord> {
  // A tool that keeps the approver's decision records it was sent back.
  const decided = await decisionValues(transaction, current, actor, "sendBack")

  const payload = { ...current.payload, ...decided }

  const [returned] = await transaction
    .update(toolRecords)
    .set({
      state: "draft",
      updatedAt: nextUpdatedAt(current),
      ...(Object.keys(decided).length > 0 && { payload }),
    })
    .where(eq(toolRecords.id, current.id))
    .returning(columns)

  if (Object.keys(decided).length > 0) {
    await writeAudit(
      transaction,
      {
        recordId: current.id,
        projectId: current.projectId,
        actor,
        action: "updated",
        reason: "The approver's decision",
        at,
      },
      payloadChanges(current.payload, payload)
    )
  }

  await writeAudit(
    transaction,
    {
      recordId: current.id,
      projectId: current.projectId,
      actor,
      action: "transitioned",
      reason: said,
      at,
    },
    [stateChange(current.state, "draft")]
  )

  return returned!
}

// The approver returns a submitted record to its writer as a draft, saying
// why. The reason is kept on the audit line, and whoever submitted it is told
// on their dashboard. The payload stays as submitted, so the writer carries on
// from it. A review answered so that it sends earlier work back, such as
// D3.8 with the funds short, is locked instead, as this iteration, which
// reopens that work (`sendsBackTo`) with the reason.
export async function sendBackRecord({
  ctx: { database, actor, transport },
  input: { recordId, reason },
}: {
  ctx: ActionContext
  input: { recordId: string; reason: string }
}): Promise<ToolRecord> {
  const record = await unsafeLoadRecord(database, recordId)

  // A review decided by a select, such as P2.1's, sends back with the
  // approver's own reason field, read once the record is locked below.
  const decided = tools.getTool(record.toolId)?.reviewDecides !== undefined
  let said = reason.trim()

  if (said === "" && !decided) {
    throw new SendBackReasonError("Say what needs changing")
  }

  await assertMay(database, actor, record.projectId, record.toolId, "approve")

  const outbox: PendingEmail[] = []

  const moved = await database.transaction(async (transaction) => {
    await assertProjectActive(transaction, record.projectId)

    const current = await unsafeLockRecord(transaction, recordId)

    if (current.state !== "submitted") {
      throw new InvalidTransitionError(
        `A ${current.state} record cannot be sent back`
      )
    }

    const tool = tools.getTool(current.toolId)

    if (tool?.reviewDecides) {
      if (current.submittedBy === actor) {
        throw new SelfApprovalError(
          "The person who submitted this record cannot review it"
        )
      }

      said = assertDecided(tool, current.payload, "sendBack")
    }

    if (tool && answersSendBack(tool, current.payload)) {
      const approved = await move(
        transaction,
        actor,
        current,
        "approved",
        outbox
      )

      return move(transaction, actor, approved, "locked", outbox, said)
    }

    const returned = await returnToDraft(transaction, actor, current, said)

    await notifySentBack(transaction, actor, current, said)
    await clearSignatureNeeded(transaction, recordId)

    // Such as the PM when the client sends D11.3 back; whoever submitted it
    // is told above.
    if (tool?.sendBackNotifies) {
      outbox.push(
        ...(await notifyRolesSentBack(
          transaction,
          actor,
          current,
          tool.sendBackNotifies,
          said,
          current.submittedBy
        ))
      )
    }

    return returned
  })

  await recordHooks().sendEmails?.(database, outbox, transport)

  return moved
}
