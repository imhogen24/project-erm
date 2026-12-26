import type { ActionContext } from "../context"
import type { Transaction } from "../audit/audit"
import type { PendingEmail } from "../notifications/raise"
import { assertProjectActive } from "../projects/projects"
import { tools } from "../tools/registry"
import { answersSendBack } from "../fields/send-back"
import {
  approvingTurn,
  rowSignatureTables,
  signatureField,
  turnsOf,
} from "./signatures"
import { ValidationError } from "./validate"
import { recordHooks } from "./hooks"
import { assertDecided } from "./decided"
import { move } from "./move-record"
import {
  type ToolRecord,
  assertMay,
  unsafeLockRecord,
  unsafeLoadRecord,
} from "./record"
import { InvalidTransitionError, SelfApprovalError } from "./record-errors"

// Refuses a tool that is locked in another way than by an approval.
export function assertHasApproval(toolId: string): void {
  // A tool locked by its rows' signatures, such as D8.3, has no approval.
  const rowsSigned = rowSignatureTables(toolId).find(
    ({ table }) => table.key === tools.getTool(toolId)?.locksWhenRowsSigned
  )

  if (rowsSigned) {
    throw new InvalidTransitionError(
      `${toolId} locks once every row of ${rowsSigned.table.label} is signed`
    )
  }
}

// Refuses a tool signed in turn, whose approving signature approves it.
export function assertNotApprovedBySigning(toolId: string): void {
  const turns = turnsOf(toolId)

  const approves = approvingTurn(toolId)

  if (turns && approves) {
    const approving = signatureField(toolId, approves)!

    throw new InvalidTransitionError(
      `${toolId} is approved by signing ${approving.label}`
    )
  }
}

// Approves and locks a record the caller has locked. Its emails go into
// `outbox`, for the caller to send once the transaction commits.
export async function approveLocked(
  transaction: Transaction,
  actor: string,
  current: ToolRecord,
  outbox: PendingEmail[],
  at?: Date
): Promise<ToolRecord> {
  if (current.state !== "submitted") {
    throw new InvalidTransitionError(
      `A ${current.state} record cannot be approved`
    )
  }

  // A review answered so that it sends the work back, such as D3.8 with
  // the funds short, is sent back instead.
  const tool = tools.getTool(current.toolId)

  if (tool && answersSendBack(tool, current.payload)) {
    throw new InvalidTransitionError(
      `${current.toolId} cannot be approved with ${tool.sendsBackTo!.field} ${tool.sendsBackTo!.is}: send it back`
    )
  }

  if (current.submittedBy === actor) {
    throw new SelfApprovalError(
      "The person who submitted this record cannot approve it"
    )
  }

  // A review decided by a select approves only on its approving answer.
  if (tool?.reviewDecides) {
    assertDecided(tool, current.payload, "approve")
  }

  // What the project's other records still hold back, such as the ERM's
  // D8.4 batch held by a D8.5 locked since it was submitted.
  const held =
    (await recordHooks().approveProblems?.(transaction, current)) ?? []

  if (held.length > 0) {
    throw new ValidationError(held)
  }

  const step = (record: ToolRecord, to: "approved" | "locked") =>
    move(transaction, actor, record, to, outbox, undefined, at)

  return step(await step(current, "approved"), "locked")
}

// Approves a submitted record and locks it in one transaction, since the next
// tool opens when this one is locked. The person who submitted it may not
// approve it, even when they also hold a role that approves: the check is on
// the person. Every signature field must be signed.
export async function approveRecord({
  ctx: { database, actor, transport },
  input: { recordId },
}: {
  ctx: ActionContext
  input: { recordId: string }
}): Promise<ToolRecord> {
  const record = await unsafeLoadRecord(database, recordId)

  assertHasApproval(record.toolId)

  await assertMay(database, actor, record.projectId, record.toolId, "approve")

  assertNotApprovedBySigning(record.toolId)

  const outbox: PendingEmail[] = []

  const locked = await database.transaction(async (transaction) => {
    await assertProjectActive(transaction, record.projectId)

    return approveLocked(
      transaction,
      actor,
      await unsafeLockRecord(transaction, recordId),
      outbox
    )
  })

  await recordHooks().sendEmails?.(database, outbox, transport)

  return locked
}
