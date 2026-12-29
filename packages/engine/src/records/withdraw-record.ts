import type { ActionContext } from "../context"
import { eq } from "drizzle-orm"

import { shownToolId } from "../app/app-definition"
import { toolRecords } from "../db/schema"
import { payloadChanges, stateChange, writeAudit } from "../audit/audit"
import { PermissionDeniedError, can } from "../permissions/permissions"
import {
  clearApprovalNeeded,
  clearSignatureNeeded,
} from "../notifications/raise"
import { assertProjectActive } from "../projects/projects"
import { systemActor } from "../system/system"
import {
  type ToolRecord,
  columns,
  nextUpdatedAt,
  unsafeLockRecord,
  unsafeLoadRecord,
} from "./record"
import { InvalidTransitionError } from "./record-errors"
import {
  rowSignaturesOf,
  signaturesOf,
  withoutSignatures,
} from "./signatures"

// The person who submitted a record takes it back as a draft before anyone
// approves it, to fix it and submit it again. Nobody else may, and it is not a
// review, so the iteration stays the same. They may withdraw while they may
// write or approve the tool (so a PM who submitted while also LE can still
// withdraw after losing LE). When they may no longer write it, withdrawing
// clears its signatures with an audit line so the new writer signs before
// submitting. The audit line for the transition says who and when, with no
// reason, so the draft is not shown as sent back. The approvers' "waiting for
// your approval" notifications for it are marked read.
export async function withdrawRecord({
  ctx: { database, actor },
  input: { recordId },
}: {
  ctx: ActionContext
  input: { recordId: string }
}): Promise<ToolRecord> {
  const record = await unsafeLoadRecord(database, recordId)

  const mayWrite =
    actor === systemActor ||
    (await can(database, actor, record.projectId, record.toolId, "write"))

  const mayApprove =
    actor !== systemActor &&
    (await can(database, actor, record.projectId, record.toolId, "approve"))

  if (!mayWrite && !mayApprove) {
    throw new PermissionDeniedError(
      `This person may not withdraw ${shownToolId(record.toolId)} on this project`
    )
  }

  return database.transaction(async (transaction) => {
    await assertProjectActive(transaction, record.projectId)

    const current = await unsafeLockRecord(transaction, recordId)

    if (current.state !== "submitted") {
      throw new InvalidTransitionError(
        `A ${current.state} record cannot be withdrawn`
      )
    }

    if (current.submittedBy !== actor) {
      throw new PermissionDeniedError(
        "Only the person who submitted this record can withdraw it"
      )
    }

    const stillWrites =
      actor === systemActor ||
      (await can(transaction, actor, current.projectId, current.toolId, "write"))

    const cleared = stillWrites
      ? undefined
      : withoutSignatures(current.toolId, current.payload)

    const [returned] = await transaction
      .update(toolRecords)
      .set({
        state: "draft",
        updatedAt: nextUpdatedAt(current),
        ...(cleared !== undefined && { payload: cleared }),
      })
      .where(eq(toolRecords.id, recordId))
      .returning(columns)

    await writeAudit(
      transaction,
      {
        recordId,
        projectId: current.projectId,
        actor,
        action: "transitioned",
      },
      [stateChange(current.state, "draft")]
    )

    if (cleared !== undefined) {
      const held = {
        ...signaturesOf(current.toolId, current.payload),
        ...rowSignaturesOf(current.toolId, current.payload),
      }

      const remaining = {
        ...signaturesOf(current.toolId, cleared),
        ...rowSignaturesOf(current.toolId, cleared),
      }

      await writeAudit(
        transaction,
        {
          recordId,
          projectId: current.projectId,
          actor,
          action: "updated",
          reason:
            "Signatures cleared: the record was withdrawn by someone who cannot write it",
        },
        payloadChanges(held, remaining)
      )
    }

    await clearApprovalNeeded(transaction, recordId)
    await clearSignatureNeeded(transaction, recordId)

    return returned!
  })
}
