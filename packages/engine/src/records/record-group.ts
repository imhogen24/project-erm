import { and, asc, eq, inArray, max } from "drizzle-orm"

import {
  payloadChanges,
  stateChange,
  writeAudit,
  type Transaction,
} from "../audit/audit"
import type { TransactionContext } from "../context"
import { auditLog, toolRecords, type JsonObject } from "../db/schema"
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
// once the transaction commits. `now` dates the step, so the records say the same
// day as what the caller saves beside them.
type GroupStep<Input = unknown> = {
  ctx: TransactionContext & { outbox?: PendingEmail[] }
  now?: Date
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

// When a step happens to a record: at `now`, but always after the record's last
// step, because its history is read in the order of these times.
async function momentOf(
  transaction: Transaction,
  { id }: ToolRecord,
  now: Date | undefined
): Promise<Date | undefined> {
  if (!now) {
    return undefined
  }

  const [last] = await transaction
    .select({ at: max(auditLog.createdAt) })
    .from(auditLog)
    .where(and(eq(auditLog.recordId, id), eq(auditLog.action, "transitioned")))

  return last?.at && last.at >= now ? new Date(last.at.getTime() + 1) : now
}

async function each(
  { ctx: { transaction }, input, now }: GroupStep,
  step: (record: ToolRecord, at: Date | undefined) => Promise<ToolRecord>
): Promise<ToolRecord[]> {
  const records = await lockGroup(transaction, input)
  const moved: ToolRecord[] = []

  // One after the other: they share the transaction's connection.
  for (const record of records) {
    moved.push(await step(record, await momentOf(transaction, record, now)))
  }

  return moved
}

// Submits every draft. Each must be complete, as one submitted alone.
export async function unsafeSubmitGroupIn(
  group: GroupStep
): Promise<ToolRecord[]> {
  const { transaction, actor, outbox = [] } = group.ctx

  return each(group, (record, at) =>
    move(transaction, actor, record, "submitted", outbox, undefined, at)
  )
}

// Makes every submitted record a draft again, with the reason on its audit line.
export async function unsafeSendBackGroupIn(
  group: GroupStep<{ reason: string }>
): Promise<ToolRecord[]> {
  const { transaction, actor } = group.ctx
  const reason = group.input.reason.trim()

  if (reason === "") {
    throw new SendBackReasonError("Say what needs changing")
  }

  return each(group, (record, at) => {
    if (record.state !== "submitted") {
      throw new InvalidTransitionError(
        `A ${record.state} record cannot be sent back`
      )
    }

    return returnToDraft(transaction, actor, record, reason, at)
  })
}

// Approves and locks every submitted record, as one approved alone: nobody
// approves what they submitted themselves.
export async function unsafeApproveGroupIn(
  group: GroupStep
): Promise<ToolRecord[]> {
  const { transaction, actor, outbox = [] } = group.ctx

  return each(group, (record, at) => {
    assertHasApproval(record.toolId)
    assertNotApprovedBySigning(record.toolId)

    return approveLocked(transaction, actor, record, outbox, at)
  })
}

// Makes every locked record a draft again, with its answers as they were locked,
// once a change to the whole group was approved. The audit lines carry no reason:
// a reason on a move to draft reads as "Sent back" (sent-back-reason.ts).
export async function unsafeReopenGroupIn(
  group: GroupStep
): Promise<ToolRecord[]> {
  const { transaction, actor } = group.ctx

  return each(group, async (record, at) => {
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
        at,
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
export async function unsafePutBackGroupIn(
  group: GroupStep<{ copies: readonly LockedCopy[]; reason: string }>
): Promise<ToolRecord[]> {
  const { transaction, actor } = group.ctx
  const { recordIds, copies, reason } = group.input

  // Every one of the group is there, or `each` refuses it.
  if (copies.some(({ recordId }) => !recordIds.includes(recordId))) {
    throw new RecordNotFoundError("A copy is of a record that is not there")
  }

  return each(group, async (record, at) => {
    if (record.state !== "draft" && record.state !== "submitted") {
      throw new InvalidTransitionError(
        `A ${record.state} record cannot be put back`
      )
    }

    const copy = copies.find(({ recordId }) => recordId === record.id)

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
      reason,
      at,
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
