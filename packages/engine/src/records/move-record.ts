import { and, eq } from "drizzle-orm"
import { z } from "zod"

import { changeRequests, toolRecords, type RecordState } from "../db/schema"
import {
  changeRequestChange,
  payloadChanges,
  stateChange,
  writeAudit,
  type Transaction,
} from "../audit/audit"
import { notifyToolsOpened, type PendingEmail } from "../notifications/raise"
import { systemActor } from "../system/system"
import { tools } from "../tools/registry"
import { applyHardStop, openToolsIn, type OpenTool } from "../workflow/workflow"
import { inheritedValues } from "./inherited"
import { lockValues, setOnLockValues } from "./filled-on-lock"
import { fieldsOff } from "./only-when"
import { withoutReview } from "./review"
import { applySendBack } from "./send-back"
import { sendsBackOnSubmit } from "../fields/send-back"
import { decisionValues, withoutDecision } from "./decision"
import { raisedOptions } from "./raised"
import { turnsOf, unsignedFields } from "./signatures"
import { ValidationError, withoutBlankRows } from "./validate"
import { recordHooks } from "./hooks"
import { latestRun } from "./runs"
import { announceLock, announceSubmit } from "./announcements"
import { askOnStart } from "./ask-signatures"
import { createRecordIn } from "./create-record"
import { type ToolRecord, columns, nextUpdatedAt } from "./record"
import { InvalidTransitionError } from "./record-errors"
import { startOf } from "./start-of"
import { submitChecks } from "./submit-checks"

// A locked record leaves locked only through an approved change request, which
// reopens it as draft (on its own, or with its group in record-group.ts), or a
// workbook rollback, which reopens it as draft or voids it. A void record never
// moves again. A group reopened by a change is locked again as it was by putting its
// copies back (record-group.ts).
const allowedTransitions: Record<RecordState, readonly RecordState[]> = {
  draft: ["submitted"],
  submitted: ["approved", "draft"],
  approved: ["locked"],
  locked: [],
  void: [],
}

// Moves a record the caller has locked one step, and records who moved it and
// when. Approving needs every signature field signed. Locking notifies the
// people who write each tool the lock opens. Emails it raises go into
// `outbox`, for the caller to send once the transaction commits. `said` is
// why a review locked with its send-back answer sent the work back. `at` is when it
// happens: a caller that dates a whole step gives it, and otherwise it is now.
export async function move(
  transaction: Transaction,
  actor: string,
  current: ToolRecord,
  to: Exclude<RecordState, "void">,
  outbox: PendingEmail[],
  said?: string,
  at?: Date
): Promise<ToolRecord> {
  if (!allowedTransitions[current.state].includes(to)) {
    throw new InvalidTransitionError(
      `A ${current.state} record cannot move to ${to}`
    )
  }

  // A living record, such as D3.2's ledger, is kept up to date for the life
  // of the project, so it never leaves draft.
  if (tools.getTool(current.toolId)?.living) {
    throw new InvalidTransitionError(
      `${current.toolId} is kept up to date for the life of the project, so it is never submitted or locked`
    )
  }

  const submitting = current.state === "draft" && to === "submitted"

  // Submitting is when a draft must be complete, and when its inherited
  // fields are copied in from their sources, so the submitted copy never
  // changes after. A draft sent back may still hold an earlier copy, which
  // the new one replaces. Signatures are written only by signing, so they are
  // kept but not checked as values.
  let payload = current.payload

  if (submitting) {
    const { written, worked } = await submitChecks(transaction, current)

    // A table's blank rows it drops on submit, such as RND.D1.1's unused
    // starting rows, are left out of the record from here on.
    payload = withoutBlankRows(current.toolId, {
      ...withoutReview(
        current.toolId,
        withoutDecision(current.toolId, written)
      ),
      ...(await inheritedValues(transaction, current)),
      ...worked.values,
    })
  }

  // A tool signed in turn is approved by a signature, and locked by the
  // last one, so the signatures after the approving one wait for the lock.
  // A review its writer sends back on submit, such as D6.9 with a check
  // Fail, locks with no approver, so nobody signs it.
  const signedInTurn = turnsOf(current.toolId) !== undefined
  const reviewTool = tools.getTool(current.toolId)

  const sentBackOnSubmit =
    reviewTool !== undefined && sendsBackOnSubmit(reviewTool, current.payload)

  if (
    !sentBackOnSubmit &&
    (to === "approved" || (to === "locked" && signedInTurn))
  ) {
    const unsigned = unsignedFields(current.toolId, current.payload, {
      forApproval: to === "approved",
      off: await fieldsOff(
        transaction,
        current.projectId,
        current.toolId,
        current.payload
      ),
    })

    if (unsigned.length > 0) {
      throw new ValidationError(unsigned)
    }
  }

  // What the workflow offered before this lock, so the tools it opens can be
  // told apart from those already open.
  const openBefore =
    to === "locked" ? await openToolsIn(transaction, current.projectId) : []

  const now = at ?? new Date()

  // Locking fills in the fields that record who submitted and when it locked,
  // such as D2.2's Drafted By.
  if (to === "locked") {
    payload = {
      ...payload,
      ...(await lockValues(transaction, current, actor, now)),
      ...(await decisionValues(transaction, current, actor, "approve")),
    }

    payload = {
      ...payload,
      ...setOnLockValues(current.toolId, payload),
      ...(await recordHooks().valuesOnLock?.(transaction, current, now)),
    }
  }

  const [moved] = await transaction
    .update(toolRecords)
    .set({
      state: to,
      payload,
      updatedAt: nextUpdatedAt(current),
      ...(to === "submitted" && { submittedBy: actor, submittedAt: now }),
      ...(to === "approved" && { approvedBy: actor, approvedAt: now }),
      ...(to === "locked" && { lockedAt: now }),
    })
    .where(eq(toolRecords.id, current.id))
    .returning(columns)

  await writeAudit(
    transaction,
    {
      recordId: current.id,
      projectId: current.projectId,
      actor,
      action: "updated",
      reason:
        to === "locked"
          ? "Filled in when locked"
          : "Inherited values copied on submit",
      at,
    },
    payloadChanges(current.payload, payload)
  )

  await writeAudit(
    transaction,
    {
      recordId: current.id,
      projectId: current.projectId,
      actor,
      action: "transitioned",
      at,
    },
    [stateChange(current.state, to)]
  )

  if (to === "locked") {
    await applyApprovedChange(transaction, actor, current)
    await applySendBack(transaction, actor, moved!, outbox, said)
    await applyHardStop(transaction, actor, current)

    // Who the record adds to the project, such as the ERM's D4.3 team,
    // before the tools it opens are announced.
    outbox.push(
      ...((await recordHooks().joinOnLock?.(transaction, moved!)) ?? [])
    )

    const openAfter = await openToolsIn(transaction, current.projectId)

    outbox.push(
      ...(await notifyToolsOpened(
        transaction,
        actor,
        current.projectId,
        openBefore,
        openAfter
      ))
    )

    outbox.push(...(await startOnLock(transaction, moved!, openAfter)))
    outbox.push(
      ...(await startRunsOnOpen(
        transaction,
        current.projectId,
        openBefore,
        openAfter
      ))
    )
    outbox.push(...(await announceLock(transaction, actor, moved!)))

    // What the lock does beyond the record, such as the ERM's NCRs, archive,
    // project closure and handover.
    outbox.push(
      ...((await recordHooks().onLock?.(transaction, actor, moved!, now)) ?? [])
    )
  }

  if (submitting) {
    outbox.push(...(await announceSubmit(transaction, actor, moved!)))
  }

  return moved!
}

// The records the lock of `record` starts (`startsOnLock`), such as D7.5's
// order when its category's D7.4 comparison locks: one of each tool that
// starts on this tool's lock, raised by the app for the same row, while the
// workflow has that tool open and the row can take a record of it. A tool
// that repeats on its own lock (`repeatsOnLock`), such as D7.6's delivery
// locked short, starts its next record only while that start holds
// something. Returns the emails their start raises.
async function startOnLock(
  transaction: Transaction,
  record: ToolRecord,
  open: readonly OpenTool[]
): Promise<PendingEmail[]> {
  const field = tools.getTool(record.toolId)?.manyRecords?.field

  const raisedFor = z
    .string()
    .min(1)
    .optional()
    .catch(undefined)
    .parse(field ? record.payload[field] : undefined)

  if (raisedFor === undefined) {
    return []
  }

  const outbox: PendingEmail[] = []

  for (const tool of tools.listTools()) {
    const many = tool.manyRecords

    // A tool that repeats on its own lock, such as D7.6's follow-up
    // delivery, starts the next only while its start holds something.
    const repeats = many?.repeatsOnLock === true && tool.id === record.toolId

    if (
      !many?.startsOnLock ||
      (many.needsLocked !== record.toolId && !repeats) ||
      !open.some((each) => each.toolId === tool.id) ||
      !(await raisedOptions(transaction, record.projectId, tool.id)).includes(
        raisedFor
      )
    ) {
      continue
    }

    const start = await startOf(
      transaction,
      record.projectId,
      tool.id,
      raisedFor
    )

    if (repeats && Object.keys(start).length === 0) {
      continue
    }

    const started = await createRecordIn({
      ctx: { transaction, actor: systemActor },
      input: {
        projectId: record.projectId,
        toolId: tool.id,
        payload: start,
        raisedFor,
      },
    })

    outbox.push(...(await askOnStart(transaction, systemActor, started)))
  }

  return outbox
}

// Run 1 of each inspection this lock opens, such as D9.2's once D9.1
// locks, started by the app for the QA Officer, who is told.
async function startRunsOnOpen(
  transaction: Transaction,
  projectId: string,
  before: readonly OpenTool[],
  after: readonly OpenTool[]
): Promise<PendingEmail[]> {
  const outbox: PendingEmail[] = []

  for (const open of after) {
    if (
      !tools.getTool(open.toolId)?.manyRecords?.runs ||
      before.some((each) => each.toolId === open.toolId) ||
      (await latestRun(transaction, projectId, open.toolId))
    ) {
      continue
    }

    const started = await createRecordIn({
      ctx: { transaction, actor: systemActor },
      input: {
        projectId,
        toolId: open.toolId,
        payload: await startOf(transaction, projectId, open.toolId, ""),
      },
    })

    outbox.push(...(await askOnStart(transaction, systemActor, started)))
  }

  return outbox
}

// Locking a record that an approved change request reopened completes that
// request.
async function applyApprovedChange(
  transaction: Transaction,
  actor: string,
  record: ToolRecord
): Promise<void> {
  const [applied] = await transaction
    .update(changeRequests)
    .set({ status: "applied", appliedAt: new Date() })
    .where(
      and(
        eq(changeRequests.recordId, record.id),
        eq(changeRequests.status, "approved")
      )
    )
    .returning({ id: changeRequests.id })

  if (!applied) {
    return
  }

  await writeAudit(
    transaction,
    {
      recordId: record.id,
      projectId: record.projectId,
      actor,
      action: "change_applied",
    },
    [changeRequestChange(applied.id, "approved", "applied")]
  )
}
