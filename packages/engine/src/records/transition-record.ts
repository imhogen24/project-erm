import type { ActionContext } from "../context"
import type { RecordState } from "../db/schema"
import type { Action } from "../permissions/permissions"
import { notifyApprovalNeeded, type PendingEmail } from "../notifications/raise"
import { assertProjectActive } from "../projects/projects"
import { tools } from "../tools/registry"
import { repeatIfAsked } from "./repeat"
import { sendsBackOnSubmit } from "../fields/send-back"
import { turnsOf } from "./signatures"
import { recordHooks } from "./hooks"
import { askRowSigners, askNextSignature } from "./ask-signatures"
import { move } from "./move-record"
import {
  type ToolRecord,
  assertMay,
  unsafeLockRecord,
  unsafeLoadRecord,
} from "./record"
import { InvalidTransitionError } from "./record-errors"

// Sending a record forward or back is writing; approving and locking are approving.
// There is no move into void: only a workbook rollback voids a record.
const actionForMove: Record<Exclude<RecordState, "void">, Action> = {
  draft: "write",
  submitted: "write",
  approved: "approve",
  locked: "approve",
}

// The record is locked while it is checked and moved, so two simultaneous
// calls cannot both move it. Screens use the steps below; this is the single
// move they are built from.
export async function unsafeTransitionRecord({
  ctx: { database, actor, transport },
  input: { recordId, to },
}: {
  ctx: ActionContext
  input: { recordId: string; to: RecordState }
}): Promise<ToolRecord> {
  if (to === "void") {
    throw new InvalidTransitionError(
      "A record becomes void only through a workbook rollback"
    )
  }

  const record = await unsafeLoadRecord(database, recordId)

  await assertMay(
    database,
    actor,
    record.projectId,
    record.toolId,
    actionForMove[to]
  )

  const { moved, emails } = await database.transaction(async (transaction) => {
    await assertProjectActive(transaction, record.projectId)

    const current = await unsafeLockRecord(transaction, recordId)
    const outbox: PendingEmail[] = []
    const result = await move(transaction, actor, current, to, outbox)

    const tool = tools.getTool(record.toolId)

    // A tool with no approver locks as it is submitted, in the same
    // transaction, so the tools after it open and nobody is asked to approve.
    // So does a review its writer sends back on submit, such as D6.9 with a
    // check Fail, which reopens the work it reviews as it locks.
    if (
      to === "submitted" &&
      tool &&
      (tool.locksOnSubmit || sendsBackOnSubmit(tool, result.payload))
    ) {
      const approved = await move(
        transaction,
        actor,
        result,
        "approved",
        outbox
      )

      const locked = await move(transaction, actor, approved, "locked", outbox)

      // A tool that repeats on this answer, such as D3.7 with Continue
      // waiting, opens its next entry at once.
      return {
        moved: (await repeatIfAsked(transaction, locked)) ?? locked,
        emails: outbox,
      }
    }

    // A tool locked by its rows' signatures, such as D8.3, asks each person
    // its rows pick to sign their row instead of asking for an approval.
    if (to === "submitted" && tool?.locksWhenRowsSigned) {
      outbox.push(...(await askRowSigners(transaction, actor, result)))

      return { moved: result, emails: outbox }
    }

    // A tool signed in turn asks for its first signature instead of an
    // approval.
    if (to === "submitted" && turnsOf(record.toolId)) {
      outbox.push(...(await askNextSignature(transaction, actor, result)))

      return { moved: result, emails: outbox }
    }

    return {
      moved: result,
      emails: [
        ...outbox,
        ...(to === "submitted"
          ? await notifyApprovalNeeded(transaction, actor, result)
          : []),
      ],
    }
  })

  await recordHooks().sendEmails?.(database, emails, transport)

  return moved
}
