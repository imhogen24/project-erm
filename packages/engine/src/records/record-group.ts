import { and, asc, eq, inArray } from "drizzle-orm"

import {
  payloadChanges,
  stateChange,
  writeAudit,
  type Transaction,
} from "../audit/audit"
import type { TransactionContext } from "../context"
import { toolRecords, type JsonObject } from "../db/schema"
import type { PendingEmail } from "../notifications/raise"
import { assertProjectActive } from "../projects/projects"
import { withLastNumbersOf, withoutLastNumbers } from "./kept-ids"
import {
  approveLocked,
  assertHasApproval,
  assertNotApprovedBySigning,
} from "./approve-record"
import { move } from "./move-record"
import { columns, nextUpdatedAt, type ToolRecord } from "./record"
import {
  InvalidTransitionError,
  RecordNotFoundError,
  SendBackReasonError,
} from "./record-errors"
import { returnToDraft } from "./send-back-record"

// Steps for several records of one project at once, inside the caller's
// transaction: all of them move, or the refusal of one undoes the whole. The
// caller checks who may do it, tells people, and sends what is put in `outbox`
// once the transaction commits.
type GroupStep<Input = unknown> = {
  ctx: TransactionContext & { outbox?: PendingEmail[] }
  input: { projectId: string; recordIds: readonly string[] } & Input
}

// Holds the records until the transaction ends, always in the order of their
// ids, so two steps on the same records never wait for each other.
async function lockGroup(
  transaction: Transaction,
  { projectId, recordIds }: GroupStep["input"]
): Promise<ToolRecord[]> {
  await assertProjectActive(transaction, projectId)

  const wanted = new Set(recordIds)

  const records = await transaction
    .select(columns)
    .from(toolRecords)
    .where(
      and(
        eq(toolRecords.projectId, projectId),
        inArray(toolRecords.id, [...wanted])
      )
    )
    .orderBy(asc(toolRecords.id))
    .for("update")

  if (records.length !== wanted.size) {
    throw new RecordNotFoundError("Not every record is on this project")
  }

  return records
}

async function each(
  records: readonly ToolRecord[],
  step: (record: ToolRecord) => Promise<ToolRecord>
): Promise<ToolRecord[]> {
  const moved: ToolRecord[] = []

  // One after the other: they share the transaction's connection.
  for (const record of records) {
    moved.push(await step(record))
  }

  return moved
}

// Submits every draft. Each must be complete, as one submitted alone.
export async function unsafeSubmitGroupIn({
  ctx: { transaction, actor, outbox = [] },
  input,
}: GroupStep): Promise<ToolRecord[]> {
  return each(await lockGroup(transaction, input), (record) =>
    move(transaction, actor, record, "submitted", outbox)
  )
}

// Makes every submitted record a draft again, with the reason on its audit line.
export async function unsafeSendBackGroupIn({
  ctx: { transaction, actor },
  input,
}: GroupStep<{ reason: string }>): Promise<ToolRecord[]> {
  const reason = input.reason.trim()

  if (reason === "") {
    throw new SendBackReasonError("Say what needs changing")
  }

  return each(await lockGroup(transaction, input), (record) => {
    if (record.state !== "submitted") {
      throw new InvalidTransitionError(
        `A ${record.state} record cannot be sent back`
      )
    }

    return returnToDraft(transaction, actor, record, reason)
  })
}

// Approves and locks every submitted record, as one approved alone: nobody
// approves what they submitted themselves.
export async function unsafeApproveGroupIn({
  ctx: { transaction, actor, outbox = [] },
  input,
}: GroupStep): Promise<ToolRecord[]> {
  return each(await lockGroup(transaction, input), (record) => {
    assertHasApproval(record.toolId)
    assertNotApprovedBySigning(record.toolId)

    return approveLocked(transaction, actor, record, outbox)
  })
}

// Makes every locked record a draft again, with its answers as they were locked,
// once a change to the whole group was approved. The audit lines carry no reason:
// a reason on a move to draft reads as "Sent back" (sent-back-reason.ts).
export async function unsafeReopenGroupIn({
  ctx: { transaction, actor },
  input,
}: GroupStep): Promise<ToolRecord[]> {
  return each(await lockGroup(transaction, input), async (record) => {
    if (record.state !== "locked") {
      throw new InvalidTransitionError(
        `A ${record.state} record cannot be reopened`
      )
    }

    const [reopened] = await transaction
      .update(toolRecords)
      .set({ state: "draft", updatedAt: nextUpdatedAt(record) })
      .where(eq(toolRecords.id, record.id))
      .returning(columns)

    await writeAudit(
      transaction,
      {
        recordId: record.id,
        projectId: record.projectId,
        actor,
        action: "transitioned",
      },
      [stateChange(record.state, "draft")]
    )

    return reopened!
  })
}

// A record as it was once locked: its answers, and who submitted and approved it.
export type LockedCopy = {
  recordId: string
  payload: JsonObject
  submittedBy: string
  submittedAt: Date
  approvedBy: string
  approvedAt: Date
}

// Gives every draft or submitted record of the group the copy it has, and locks it
// again as it was then. Only the highest ID its tables gave stays (kept-ids.ts). A record with no copy was started since, and is voided. The
// work was approved before, so nothing is checked, and nothing follows that follows
// a lock: no tool is announced and no record started.
export async function unsafePutBackGroupIn({
  ctx: { transaction, actor },
  input,
}: GroupStep<{ copies: readonly LockedCopy[]; reason: string }>): Promise<
  ToolRecord[]
> {
  const records = await lockGroup(transaction, input)

  if (
    input.copies.some(
      ({ recordId }) => !records.some(({ id }) => id === recordId)
    )
  ) {
    throw new RecordNotFoundError("A copy is of a record that is not there")
  }

  return each(records, async (record) => {
    if (record.state !== "draft" && record.state !== "submitted") {
      throw new InvalidTransitionError(
        `A ${record.state} record cannot be put back`
      )
    }

    const copy = input.copies.find(({ recordId }) => recordId === record.id)

    const [moved] = await transaction
      .update(toolRecords)
      .set({
        updatedAt: nextUpdatedAt(record),
        ...(copy
          ? {
              state: "locked" as const,
              payload: withLastNumbersOf(
                record.toolId,
                copy.payload,
                record.payload
              ),
              submittedBy: copy.submittedBy,
              submittedAt: copy.submittedAt,
              approvedBy: copy.approvedBy,
              approvedAt: copy.approvedAt,
              // A group is locked as it is approved.
              lockedAt: copy.approvedAt,
            }
          : { state: "void" as const }),
      })
      .where(eq(toolRecords.id, record.id))
      .returning(columns)

    const about = {
      recordId: record.id,
      projectId: record.projectId,
      actor,
      reason: input.reason,
    }

    await writeAudit(
      transaction,
      { ...about, action: "updated" },
      payloadChanges(
        withoutLastNumbers(record.toolId, record.payload),
        withoutLastNumbers(record.toolId, moved!.payload)
      )
    )
    await writeAudit(transaction, { ...about, action: "transitioned" }, [
      stateChange(record.state, moved!.state),
    ])

    return moved!
  })
}
