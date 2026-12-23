import { isDeepStrictEqual } from "node:util"

import { DrizzleQueryError, and, desc, eq, ne } from "drizzle-orm"
import { DatabaseError } from "pg"
import { z } from "zod"

import type { Database } from "@/db"
import {
  auditLog,
  changeRequests,
  files,
  people,
  projects,
  toolRecords,
  type JsonObject,
  type RecordState,
} from "@/db/schema"
import {
  changeRequestChange,
  payloadChanges,
  stateChange,
  writeAudit,
  type Transaction,
} from "@imhogen/engine/audit"
import {
  PermissionDeniedError,
  assertCan,
  rolesOn,
  type Action,
} from "@imhogen/engine/permissions"
import { haltedFor } from "@/server/permissions/work-halted"
import type { Transport } from "@/server/email/email"
import {
  clearApprovalNeeded,
  clearSignatureNeeded,
  clearSignatureNeededFor,
  notifyApprovalNeeded,
  notifyLockAnnounced,
  notifyRowSignaturesNeeded,
  notifyRolesSentBack,
  notifySentBack,
  notifyRaised,
  notifyRowAnnounced,
  notifySignatureNeeded,
  notifySubmitAnnounced,
  notifyToolsOpened,
  type PendingEmail,
} from "@imhogen/engine/notifications/raise"
import { sendNotificationEmails } from "@/server/notifications/raise"
import { assertProjectActive } from "@imhogen/engine/projects/projects"
import { systemActor } from "@imhogen/engine/system"
import type {
  TableField,
  ToolDefinition,
} from "@imhogen/engine/tools/define-tool"
import { tools } from "@imhogen/engine/tools/registry"
import {
  ToolNotAvailableError,
  applyHardStop,
  assertAvailable,
  openToolsIn,
  type OpenTool,
} from "@imhogen/engine/workflow/workflow"

import {
  inheritedValues,
  readPayload,
  withoutHiddenAnswers,
  withoutInherited,
} from "@imhogen/engine/records/inherited"
import {
  lockValues,
  setOnLockValues,
  unmetSubmitRules,
} from "@imhogen/engine/records/filled-on-lock"
import { rowsNotNeeded } from "@imhogen/engine/records/not-needed"
import { fieldsOff } from "@imhogen/engine/records/only-when"
import { repeatIfAsked } from "@imhogen/engine/records/repeat"
import { keepReadOnly } from "@imhogen/engine/records/read-only"
import {
  keepReviewed,
  reviewKeys,
  unmetReview,
  withReview,
  withoutReview,
} from "@imhogen/engine/records/review"
import { DRAFTING_ASSIGNMENT } from "@/lib/drafting-assignment"
import { TEAM_ASSIGNMENT } from "@/lib/team-assignment"
import { ROUTING_TRAVELER } from "@/lib/routing-traveler"
import { COMPLETION_NOTICE } from "@/lib/completion-notice"
import { VAULT_LOCK } from "@/lib/vault-lock"
import { HANDOVER_CERTIFICATE } from "@/lib/handover-certificate"
import { ghs } from "@/lib/cost-estimation"
import { joinRoster } from "@/server/team/team-assignment"
import {
  hasInternalFields,
  readsAsClient,
  withoutInternalValues,
} from "@imhogen/engine/records/shown-fields"
import { applySendBack } from "@imhogen/engine/records/send-back"
import {
  answersSendBack,
  sendsBackOnSubmit,
} from "@imhogen/engine/fields/send-back"
import { fillText, placeholdersIn } from "@imhogen/engine/tools/placeholders"
import { shownDay } from "@imhogen/engine/fields/shown-day"
import { submittedValues } from "./submitted-values"
import {
  columnsWrittenBy,
  withWrittenColumns,
} from "@imhogen/engine/records/column-writers"
import { tellPicked } from "@imhogen/engine/records/picked"
import {
  decisionValues,
  heldDecision,
  withoutDecision,
} from "@imhogen/engine/records/decision"
import { heldIssued, issuedValues } from "@imhogen/engine/records/issued"
import {
  heldRaised,
  raisedOptions,
  raisedValues,
} from "@imhogen/engine/records/raised"
import { startOf } from "./start-of"
import { datedKeys, datedOnSave } from "@imhogen/engine/records/dated-on-save"
import { figuresOnLock } from "./figures-on-lock"
import { announceWorkResumed } from "./work-resumed"
import { unmetKeptRows } from "./kept-rows"
import { withLoggedBy } from "@imhogen/engine/records/logged-by"
import { unmetOptionsFrom } from "@imhogen/engine/records/options-from"
import {
  approvingTurn,
  isSigned,
  reviewingTurn,
  isSignedCell,
  nextTurn,
  rowSignatureLabel,
  rowSignatureTables,
  rowSignaturesOf,
  rowsOf,
  signatureField,
  signaturesOf,
  turnsOf,
  turnsOpen,
  unsignedFields,
  signOffOpen,
  signOffWaits,
  signOffsDue,
  unsignedRows,
  withFrozenRows,
  withKeptSignOffs,
  withRowSignatures,
  withoutSignatures,
  type RowSignature,
  type SignatureColumn,
} from "@imhogen/engine/records/signatures"
import {
  ValidationError,
  assertValid,
  withoutBlankRows,
} from "@imhogen/engine/records/validate"
import {
  coatingClearedError,
  routingTravelerOnSubmit,
} from "@/server/fabrication/batch-qc"
import { completionSignErrors } from "@/server/fabrication/completion"
import { freeWorkCells } from "@/server/fabrication/hub"
import { lockArchive } from "@/server/documentation/vault-lock"
import { PROJECT_CLOSURE } from "@/lib/project-ledger-closure"
import { closeProject } from "@/server/support/project-ledger-closure"
import { lockHandover } from "@/server/delivery/handover-certificate"
import { NCR } from "@/lib/ncr"
import { fileIdOf } from "@imhogen/engine/fields/file-reference"
import {
  onSiteInput,
  type OnSiteInput,
} from "@imhogen/engine/fields/on-site-signature"
import { REWORK_ORDER, YES } from "@/lib/rework-order"
import { ncrStarts } from "@/server/quality/ncrs"
import { failedToolOf, reworkStart } from "@/server/quality/rework"
import { latestRun, nextRunStart } from "@imhogen/engine/records/runs"

// `updatedAt` is what a screen sends back with its next save, so a save made
// over someone else's newer one is refused.
export type ToolRecord = {
  id: string
  projectId: string
  toolId: string
  cycle: number
  state: RecordState
  payload: JsonObject
  updatedAt: Date
  submittedBy: string | null
  submittedAt: Date | null
  approvedBy: string | null
  approvedAt: Date | null
  lockedAt: Date | null
}

export class InvalidTransitionError extends Error {}

export class RecordNotEditableError extends Error {}

export class RecordNotFoundError extends Error {}

export class SelfApprovalError extends Error {}

// Carries the newer record, so the screen can show what changed.
export class StaleRecordError extends Error {
  readonly record: ToolRecord

  constructor(record: ToolRecord) {
    super("Someone else saved this record after you opened it")
    this.record = record
  }
}

// A locked record leaves locked only through an approved change request, which
// reopens it as draft, or a workbook rollback, which reopens it as draft or
// voids it. A void record never moves again.
const allowedTransitions: Record<RecordState, readonly RecordState[]> = {
  draft: ["submitted"],
  submitted: ["approved", "draft"],
  approved: ["locked"],
  locked: [],
  void: [],
}

// `cycle` is for a tool that repeats once per payment milestone. Left out, the
// record gets the cycle the workflow map opens next.
type NewRecord = {
  projectId: string
  toolId: string
  cycle?: number
  payload?: JsonObject
  // The app job opening a tool only it opens, such as D3.11. Only the
  // system actor's create counts as one.
  byJob?: true
  // The earlier tool's row a record of a tool of many records is raised
  // for, such as D7.3's D7.2 category (@imhogen/engine/records/raised).
  raisedFor?: string
  // What the system fills on a record the app raises, such as the
  // inspection line a D9.5 NCR came from. Only the system actor's count.
  systemValues?: JsonObject
}

// `expectedUpdatedAt` is the `updatedAt` of the record the screen opened, or
// left out when the tool had no record yet.
type DraftSave = {
  projectId: string
  toolId: string
  cycle: number
  values: JsonObject
  expectedUpdatedAt?: Date
}

const columns = {
  id: toolRecords.id,
  projectId: toolRecords.projectId,
  toolId: toolRecords.toolId,
  cycle: toolRecords.cycle,
  state: toolRecords.state,
  payload: toolRecords.payload,
  updatedAt: toolRecords.updatedAt,
  submittedBy: toolRecords.submittedBy,
  submittedAt: toolRecords.submittedAt,
  approvedBy: toolRecords.approvedBy,
  approvedAt: toolRecords.approvedAt,
  lockedAt: toolRecords.lockedAt,
}

// Always later than the record's last save, even within one millisecond, so
// a save made over it can always be told apart from it.
function nextUpdatedAt(record: ToolRecord): Date {
  return new Date(Math.max(Date.now(), record.updatedAt.getTime() + 1))
}

// The system holds no roles, so it skips the permission check to read and
// write, but it can never approve or lock. Every check after this one still
// applies to it.
async function assertMay(
  database: Pick<Database, "select">,
  actor: string,
  projectId: string,
  toolId: string,
  action: Action
): Promise<void> {
  if (actor !== systemActor) {
    await assertCan(database, actor, projectId, toolId, action)

    return
  }

  if (action === "approve") {
    throw new PermissionDeniedError(
      `The system may not approve or lock ${toolId}`
    )
  }
}

// The workflow map must have the tool open on this project. Two simultaneous
// creates both find it open, so the unique index on tool and cycle refuses the
// second.
export async function createRecord(
  database: Database,
  actor: string,
  input: NewRecord,
  transport?: Transport
): Promise<ToolRecord> {
  const outbox: PendingEmail[] = []

  try {
    const record = await database.transaction(async (transaction) => {
      const created = await createRecordIn(transaction, actor, input)

      outbox.push(...(await askOnStart(transaction, actor, created)))
      outbox.push(
        ...(await announceRows(transaction, actor, undefined, created))
      )

      return created
    })

    await sendNotificationEmails(database, outbox, transport)

    return record
  } catch (error) {
    // Drizzle wraps the driver's error, so the broken rule is on its cause.
    if (
      error instanceof DrizzleQueryError &&
      error.cause instanceof DatabaseError &&
      error.cause.constraint === "tool_records_one_live_per_cycle"
    ) {
      throw new ToolNotAvailableError(
        `${input.toolId} cannot be started: ${input.toolId} already has a record`
      )
    }

    throw error
  }
}

// The same, inside the caller's transaction, so the website intake saves D1.1
// together with the project it belongs to.
export async function createRecordIn(
  transaction: Transaction,
  actor: string,
  input: NewRecord
): Promise<ToolRecord> {
  await assertMay(transaction, actor, input.projectId, input.toolId, "write")

  // A record the app starts on another's lock, such as D7.5's order when
  // D7.4 locks, is never started by a person.
  const many = tools.getTool(input.toolId)?.manyRecords

  if (many?.startsOnLock && actor !== systemActor) {
    throw new ToolNotAvailableError(
      `${input.toolId} records start when ${many.needsLocked} locks`
    )
  }

  // Nor is a run of an inspection, such as D9.2's: the app starts Run 1
  // when the tool opens, and each later run after rework.
  if (many?.runs && actor !== systemActor) {
    throw new ToolNotAvailableError(
      `${input.toolId} runs are started by the app`
    )
  }

  // Nor is a record the app alone raises, such as a D9.5 NCR.
  if (many?.byApp && actor !== systemActor) {
    throw new ToolNotAvailableError(
      `${input.toolId} records are raised by the app`
    )
  }

  // A new record is a draft, so required fields are not checked yet.
  const payload = assertValid(input.toolId, input.payload ?? {}, {
    forSubmit: false,
  })

  await assertProjectActive(transaction, input.projectId)

  const cycle = await assertAvailable(
    transaction,
    input.projectId,
    input.toolId,
    input.cycle,
    input.byJob === true && actor === systemActor
  )

  const raised = await raisedValues(
    transaction,
    input.projectId,
    input.toolId,
    input.raisedFor
  )

  // A run is numbered by its cycle: Run 1, Run 2.
  if (many?.runs) {
    raised[many.field] = cycle
  }

  // A number the record is given, such as D3.4's invoice number, is taken
  // here, so a record that cannot be created never uses one up.
  const [record] = await transaction
    .insert(toolRecords)
    .values({
      projectId: input.projectId,
      toolId: input.toolId,
      cycle,
      payload: {
        ...payload,
        ...(actor === systemActor ? input.systemValues : undefined),
        ...raised,
        ...(await issuedValues(transaction, input.toolId)),
      },
    })
    .returning(columns)

  await writeAudit(
    transaction,
    {
      recordId: record!.id,
      projectId: input.projectId,
      actor,
      action: "created",
    },
    [stateChange(null, "draft"), ...payloadChanges({}, record!.payload)]
  )

  await tellPicked(transaction, actor, record!, undefined, record!.payload)

  return record!
}

// Reads the record and holds its row until the transaction ends, so a second
// call waits and then sees what the first one did.
export async function lockRecord(
  transaction: Transaction,
  recordId: string
): Promise<ToolRecord> {
  const [record] = await transaction
    .select(columns)
    .from(toolRecords)
    .where(eq(toolRecords.id, recordId))
    .for("update")

  if (!record) {
    throw new RecordNotFoundError(`No record with id ${recordId}`)
  }

  return record
}

// The record as this person's screen shows it.
// A tool the client reads only once locked shows them nothing before. Someone
// who also holds a staff role on the project reads it as staff.
export async function hiddenFromClient(
  database: Pick<Database, "select">,
  actor: string,
  record: { projectId: string; toolId: string; state: RecordState }
): Promise<boolean> {
  if (
    record.state === "locked" ||
    !tools.getTool(record.toolId)?.clientReadsOnceLocked
  ) {
    return false
  }

  const held = await rolesOn(database, actor, record.projectId)

  return held.length > 0 && held.every((role) => role === "Client")
}

async function asShownTo(
  database: Pick<Database, "select">,
  actor: string,
  record: ToolRecord
): Promise<ToolRecord> {
  if (await hiddenFromClient(database, actor, record)) {
    return { ...record, payload: {} }
  }

  const payload = await readPayload(database, record)

  const shown = await withoutHiddenAnswers(database, actor, {
    ...record,
    payload,
  })

  // The client never gets the values of IMHOGEN's own fields, such as the
  // hard limits kept in view before a negotiation.
  return {
    ...record,
    payload:
      hasInternalFields(record.toolId) &&
      (await readsAsClient(database, actor, record.projectId))
        ? withoutInternalValues(record.toolId, shown)
        : shown,
  }
}

// Loads the record without a permission check, for the operations below that
// need its project and tool before they can check.
async function loadRecord(
  database: Database,
  recordId: string
): Promise<ToolRecord> {
  const [record] = await database
    .select(columns)
    .from(toolRecords)
    .where(eq(toolRecords.id, recordId))

  if (!record) {
    throw new RecordNotFoundError(`No record with id ${recordId}`)
  }

  return record
}

export async function getRecord(
  database: Database,
  actor: string,
  recordId: string
): Promise<ToolRecord> {
  const record = await loadRecord(database, recordId)

  await assertMay(database, actor, record.projectId, record.toolId, "read")

  return await asShownTo(database, actor, record)
}

// Sending a record forward or back is writing; approving and locking are approving.
// There is no move into void: only a workbook rollback voids a record.
const actionForMove: Record<Exclude<RecordState, "void">, Action> = {
  draft: "write",
  submitted: "write",
  approved: "approve",
  locked: "approve",
}

const rowObject = z.record(z.string(), z.json())

// What the system wrote, such as an invite's time, a table the system keeps
// or a row's worked-out total, is not the writer's to answer, so submitting
// does not check it.
function withoutSystemValues(toolId: string, payload: JsonObject): JsonObject {
  const fields = tools.getTool(toolId)?.fields ?? []

  return Object.fromEntries(
    Object.entries(payload).flatMap(([key, value]) => {
      const field = fields.find((each) => each.key === key)

      if (field?.systemFilled || (field?.type === "table" && field.readOnly)) {
        return []
      }

      if (field?.type !== "table" || !Array.isArray(value)) {
        return [[key, value]]
      }

      const system = field.columns
        .filter((column) => column.systemFilled)
        .map((column) => column.key)

      if (system.length === 0) {
        return [[key, value]]
      }

      return [
        [
          key,
          value.map((row) => {
            const cells = rowObject.safeParse(row)

            return cells.success
              ? Object.fromEntries(
                  Object.entries(cells.data).filter(
                    ([column]) => !system.includes(column)
                  )
                )
              : row
          }),
        ],
      ]
    })
  )
}

// What submitting a draft checks, which refuses it with every field error:
// the answers complete, the tool's submit rules, and picks and kept rows
// still holding. Also used before a send that locks without a submit, such
// as D6.1's.
async function submitChecks(transaction: Transaction, current: ToolRecord) {
  const written = withoutInherited(current.toolId, current.payload)

  assertValid(
    current.toolId,
    withoutSystemValues(
      current.toolId,
      withoutSignatures(current.toolId, written)
    ),
    { forSubmit: true }
  )

  // What submitting works out, such as D3.7's variance, is what the
  // submit rules read beside the answers.
  const worked = await submittedValues(transaction, current)

  const unmet = [
    ...(tools.getTool(current.toolId)?.submitNeeds ?? []).filter(
      (need) =>
        !current.payload[need.field] &&
        !(need.unless && current.payload[need.unless.field] === need.unless.is)
    ),
    ...unmetSubmitRules(
      current.toolId,
      { ...current.payload, ...worked.values },
      await rowsNotNeeded(transaction, current.projectId, current.toolId)
    ),
    // Each row's sign-off due on the draft, such as D8.1's tasks marked Done.
    ...signOffsDue(current.toolId, current.payload).map((cell) => ({
      ...cell,
      message: "Must be signed",
    })),
  ]

  if (unmet.length > 0) {
    throw new ValidationError(unmet)
  }

  // A pick from another tool's table must still be one of its rows, and
  // not one another record already holds. A row the table started on
  // from another tool stays, with its locked cells as the app set them.
  const errors = [
    ...worked.errors,
    ...(await unmetOptionsFrom(transaction, current)),
    ...(await unmetKeptRows(transaction, current)),
  ]

  if (errors.length > 0) {
    throw new ValidationError(errors)
  }

  return { written, worked }
}

// Refuses a draft that submitting would refuse, with the same errors.
export async function assertSubmittable(
  transaction: Transaction,
  current: ToolRecord
): Promise<void> {
  await submitChecks(transaction, current)
}

// Moves a record the caller has locked one step, and records who moved it and
// when. Approving needs every signature field signed. Locking notifies the
// people who write each tool the lock opens. Emails it raises go into
// `outbox`, for the caller to send once the transaction commits. `said` is
// why a review locked with its send-back answer sent the work back.
async function move(
  transaction: Transaction,
  actor: string,
  current: ToolRecord,
  to: Exclude<RecordState, "void">,
  outbox: PendingEmail[],
  said?: string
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

  const now = new Date()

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
      ...(await figuresOnLock(transaction, current, now)),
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
    },
    [stateChange(current.state, to)]
  )

  if (to === "locked") {
    await applyApprovedChange(transaction, actor, current)
    await applySendBack(transaction, actor, moved!, outbox, said)
    await applyHardStop(transaction, actor, current)

    // A locked team assignment (D4.3), or Tier 3's drafting assignment
    // (T3.D4.8a), adds its roster to the project.
    if (
      current.toolId === TEAM_ASSIGNMENT ||
      current.toolId === DRAFTING_ASSIGNMENT
    ) {
      outbox.push(
        ...(await joinRoster(transaction, current.projectId, moved!.payload))
      )
    }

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
    await raiseNcrs(transaction, moved!)
    await raiseReworkOrder(transaction, moved!)
    outbox.push(...(await retestAfterRework(transaction, moved!)))

    outbox.push(...(await announceLock(transaction, actor, moved!)))
    outbox.push(...(await announceWorkResumed(transaction, actor, moved!)))

    // The project leaves fabrication: its machines go Idle.
    if (moved!.toolId === COMPLETION_NOTICE) {
      await freeWorkCells(transaction, actor, moved!.projectId)
    }

    // The project's CAD archive is locked (the archive screen).
    if (moved!.toolId === VAULT_LOCK) {
      await lockArchive(transaction, actor, moved!.projectId, now)
    }

    // The project is closed for good.
    if (moved!.toolId === PROJECT_CLOSURE) {
      await closeProject(
        transaction,
        actor,
        moved!.projectId,
        moved!.payload,
        now
      )
    }

    // The machine is handed over, and its warranty starts.
    if (moved!.toolId === HANDOVER_CERTIFICATE) {
      outbox.push(...(await lockHandover(transaction, actor, moved!)))
    }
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

    const started = await createRecordIn(transaction, systemActor, {
      projectId: record.projectId,
      toolId: tool.id,
      payload: start,
      raisedFor,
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

    const started = await createRecordIn(transaction, systemActor, {
      projectId,
      toolId: open.toolId,
      payload: await startOf(transaction, projectId, open.toolId, ""),
    })

    outbox.push(...(await askOnStart(transaction, systemActor, started)))
  }

  return outbox
}

// One D9.5 NCR for each failed line of an inspection run as it locks, each
// numbered and filled from its line, and the QA Officer told of each.
async function raiseNcrs(transaction: Transaction, run: ToolRecord) {
  if (!tools.getTool(run.toolId)?.manyRecords?.runs) {
    return
  }

  for (const start of await ncrStarts(transaction, run)) {
    const ncr = await createRecordIn(transaction, systemActor, {
      projectId: run.projectId,
      toolId: NCR,
      payload: start.payload,
      systemValues: start.systemValues,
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

  const order = await createRecordIn(transaction, systemActor, {
    projectId: ncr.projectId,
    toolId: REWORK_ORDER,
    payload: start.payload,
    systemValues: start.systemValues,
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
    (await startNextRun(transaction, order.projectId, toolId, {
      unlessOpen: true,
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

// Starts the next run of an inspection, such as D9.2's Run 2 once a rework
// order for one of its NCRs locks, on the last run's answers for the QA
// Officer to check again, and tells them. Refused while a run is still
// open, or before any has locked.
export async function startNextRun(
  transaction: Transaction,
  projectId: string,
  toolId: string
): Promise<{ record: ToolRecord; emails: PendingEmail[] }>
// With `unlessOpen`, a run still open is left to re-check the line instead,
// decided under the same lock, so two rework orders locking at once start
// one run between them.
export async function startNextRun(
  transaction: Transaction,
  projectId: string,
  toolId: string,
  options: { unlessOpen: true }
): Promise<{ record: ToolRecord; emails: PendingEmail[] } | undefined>
export async function startNextRun(
  transaction: Transaction,
  projectId: string,
  toolId: string,
  options?: { unlessOpen: true }
): Promise<{ record: ToolRecord; emails: PendingEmail[] } | undefined> {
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

  if (last?.state !== "locked" && options?.unlessOpen && last) {
    return undefined
  }

  if (last?.state !== "locked") {
    throw new ToolNotAvailableError(
      last
        ? `Run ${last.cycle} of ${toolId} is still open`
        : `${toolId} has no locked run yet`
    )
  }

  const record = await createRecordIn(transaction, systemActor, {
    projectId,
    toolId,
    payload: nextRunStart(toolId, last.payload),
  })

  return {
    record,
    emails: await askOnStart(transaction, systemActor, record),
  }
}

// What a tool's announcement says of the record, each [key] filled from
// it, a date as people read it, such as "21 Jun 2027", and an amount in
// cedis, such as D10.6's "GHS 250,000.00"; or nothing when the record's
// answer does not call for it (`when`).
function announced(
  record: ToolRecord,
  announcement: ToolDefinition["announcesOnSubmit"]
): string | undefined {
  if (
    !announcement ||
    (announcement.when &&
      record.payload[announcement.when.field] !== announcement.when.is)
  ) {
    return undefined
  }

  const fields = tools.getTool(record.toolId)?.fields ?? []

  const fills = Object.fromEntries(
    placeholdersIn(announcement.message).map((key) => {
      const held = record.payload[key]
      const value = String(held ?? "")
      const type = fields.find((field) => field.key === key)?.type
      const money = z.number().safeParse(held)

      if (type === "currency" && money.success) {
        return [key, ghs(money.data)]
      }

      return [key, type === "date" ? shownDay(value) : value]
    })
  )

  return fillText(announcement.message, fills)
}

// The tool's `announcesOnLock`, once its record locks: the roles it names
// told its message, each [key] filled from the locked record.
async function announceLock(
  transaction: Transaction,
  actor: string,
  record: ToolRecord
): Promise<PendingEmail[]> {
  const announcements = [
    tools.getTool(record.toolId)?.announcesOnLock ?? [],
  ].flat()

  const emails: PendingEmail[] = []

  for (const announcement of announcements) {
    const message = announced(record, announcement)

    if (message) {
      emails.push(
        ...(await notifyLockAnnounced(
          transaction,
          actor,
          record,
          announcement.notifies,
          message
        ))
      )
    }
  }

  return emails
}

// The tool's `announcesRowOnSave`, as a draft is saved: each row of its
// table that has come to hold the answer, with every column it needs
// filled, since the draft was last saved, such as D11.2's point that
// arrived damaged, told to the PM and the QA with what is wrong and what
// will be done.
async function announceRows(
  transaction: Transaction,
  actor: string,
  before: JsonObject | undefined,
  record: ToolRecord
): Promise<PendingEmail[]> {
  const rules = [tools.getTool(record.toolId)?.announcesRowOnSave ?? []].flat()
  const emails: PendingEmail[] = []

  for (const rule of rules) {
    const heard = (row: z.infer<typeof tableRows>[number] | undefined) =>
      row?.[rule.when.column] === rule.when.is &&
      rule.needs.every((key) => String(row[key] ?? "").trim() !== "")

    // The same row moved up when one above it was removed was told already.
    const sameRow = (
      row: z.infer<typeof tableRows>[number],
      other: z.infer<typeof tableRows>[number]
    ) =>
      rule.needs.every(
        (key) =>
          String(row[key] ?? "").trim() === String(other[key] ?? "").trim()
      )

    const earlier = tableRows.parse(before?.[rule.table])

    for (const [index, row] of tableRows
      .parse(record.payload[rule.table])
      .entries()) {
      const told =
        heard(earlier[index]) ||
        earlier.some((other) => heard(other) && sameRow(row, other))

      if (heard(row) && !told) {
        const fills = Object.fromEntries(
          placeholdersIn(rule.message).map((key) => [
            key,
            String(row[key] ?? "").trim(),
          ])
        )

        emails.push(
          ...(await notifyRowAnnounced(
            transaction,
            actor,
            record,
            rule.notifies,
            fillText(rule.message, fills),
            rule.title
          ))
        )
      }
    }
  }

  return emails
}

// The tool's `announcesOnSubmit`, as its record is submitted, such as the
// PM told of the breakdown that held up D8.1's shift.
async function announceSubmit(
  transaction: Transaction,
  actor: string,
  record: ToolRecord
): Promise<PendingEmail[]> {
  const announcement = tools.getTool(record.toolId)?.announcesOnSubmit
  const message = announced(record, announcement)

  return announcement && message
    ? notifySubmitAnnounced(
        transaction,
        actor,
        record,
        announcement.notifies,
        message
      )
    : []
}

// The record is locked while it is checked and moved, so two simultaneous
// calls cannot both move it. Screens use the steps below; this is the single
// move they are built from.
export async function transitionRecord(
  database: Database,
  actor: string,
  recordId: string,
  to: RecordState,
  transport?: Transport
): Promise<ToolRecord> {
  if (to === "void") {
    throw new InvalidTransitionError(
      "A record becomes void only through a workbook rollback"
    )
  }

  const record = await loadRecord(database, recordId)

  await assertMay(
    database,
    actor,
    record.projectId,
    record.toolId,
    actionForMove[to]
  )

  const { moved, emails } = await database.transaction(async (transaction) => {
    await assertProjectActive(transaction, record.projectId)

    const current = await lockRecord(transaction, recordId)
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

  await sendNotificationEmails(database, emails, transport)

  return moved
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

// Saves checked values over a draft the caller has locked. A signature vouches
// for the values it was given on, so editing any other field clears every
// signature, with its own audit lines, but a sign-off a role gave on a row,
// such as D8.1's finished task, vouches for its row alone, so it stays
// while that row is unchanged (withKeptSignOffs). Saving the same values
// changes nothing.
async function writeDraft(
  transaction: Transaction,
  actor: string,
  current: ToolRecord,
  values: JsonObject
): Promise<ToolRecord> {
  if (current.state !== "draft") {
    throw new RecordNotEditableError(
      `A ${current.state} record cannot be edited`
    )
  }

  const before = withoutSignatures(current.toolId, current.payload)
  const signatures = signaturesOf(current.toolId, current.payload)
  const rowSignatures = rowSignaturesOf(current.toolId, current.payload)

  const kept = {
    ...keepReviewed(
      current.toolId,
      current.payload,
      keepReadOnly(current.toolId, current.payload, values)
    ),
    ...heldDecision(current.toolId, current.payload),
    ...heldIssued(current.toolId, current.payload),
    ...heldRaised(current.toolId, current.payload),
  }

  for (const key of datedKeys(current.toolId)) {
    delete kept[key]
  }

  // A row signed off in a column that freezes it stays as signed, so the
  // edit check and the audit see only what is stored.
  const next = withFrozenRows(current.toolId, current.payload, {
    ...kept,
    ...datedOnSave(current.toolId, current.payload, kept),
  })

  const edited = !isDeepStrictEqual(
    withoutInherited(current.toolId, before),
    next
  )

  // A tool signed from a field is signed for what it sent, which an edit can
  // no longer change (freezesOnceSet), so its signatures stay.
  const turns = turnsOf(current.toolId)
  const keeps = turns !== undefined && "from" in turns

  // A signature given on site, such as D11.1's driver's, is for the record
  // as it stood, so any edit clears it, even where the others stay.
  const standing = edited
    ? Object.fromEntries(
        Object.entries(signatures).filter(
          ([key]) => !signatureField(current.toolId, key)?.onSite
        )
      )
    : signatures

  const payload =
    edited && !keeps
      ? withKeptSignOffs(current.toolId, current.payload, next)
      : withRowSignatures({ ...next, ...standing }, rowSignatures)

  if (isDeepStrictEqual(payload, current.payload)) {
    return current
  }

  const [updated] = await transaction
    .update(toolRecords)
    .set({ payload, updatedAt: nextUpdatedAt(current) })
    .where(eq(toolRecords.id, current.id))
    .returning(columns)

  const entry = {
    recordId: current.id,
    projectId: current.projectId,
    actor,
    action: "updated" as const,
  }

  await writeAudit(transaction, entry, payloadChanges(before, next))

  await tellPicked(transaction, actor, current, current.payload, payload)

  const held = { ...signatures, ...rowSignatures }

  const remaining = {
    ...signaturesOf(current.toolId, payload),
    ...rowSignaturesOf(current.toolId, payload),
  }

  if (edited && !isDeepStrictEqual(held, remaining)) {
    await writeAudit(
      transaction,
      { ...entry, reason: "Signatures cleared: the record was edited" },
      payloadChanges(held, remaining)
    )
  }

  return updated!
}

export async function updateRecord(
  database: Database,
  actor: string,
  recordId: string,
  payload: JsonObject
): Promise<ToolRecord> {
  const record = await loadRecord(database, recordId)

  await assertMay(database, actor, record.projectId, record.toolId, "write")

  // Only a draft can be edited, so required fields are not checked here.
  const checked = assertValid(record.toolId, payload, { forSubmit: false })

  return database.transaction(async (transaction) => {
    await assertProjectActive(transaction, record.projectId)

    return writeDraft(
      transaction,
      actor,
      await lockRecord(transaction, recordId),
      checked
    )
  })
}

// The record of the tool and cycle that is not void, if there is one.
async function liveRecord(
  database: Pick<Database, "select">,
  input: Pick<DraftSave, "projectId" | "toolId" | "cycle">
): Promise<ToolRecord | undefined> {
  const [record] = await database
    .select(columns)
    .from(toolRecords)
    .where(
      and(
        eq(toolRecords.projectId, input.projectId),
        eq(toolRecords.toolId, input.toolId),
        eq(toolRecords.cycle, input.cycle),
        ne(toolRecords.state, "void")
      )
    )

  return record
}

// The newer record goes back as the screen would show it.
async function staleError(
  database: Pick<Database, "select">,
  actor: string,
  record: ToolRecord
): Promise<StaleRecordError> {
  return new StaleRecordError(await asShownTo(database, actor, record))
}

// Creates the tool's record for the cycle when it has none, if the workflow
// has the tool open, or saves over its draft. A save is refused with
// StaleRecordError, changing nothing, when the record is not the one the
// screen opened: someone created it, or saved it, in between. Saving never
// needs the whole form to be valid; only submitting does.
export async function saveDraft(
  database: Database,
  actor: string,
  input: DraftSave,
  transport?: Transport
): Promise<ToolRecord> {
  // A submitted record whose approver fills fields of their own, such as
  // D4.2's conflict check, takes the approver's answers instead.
  if (reviewKeys(input.toolId).length > 0) {
    const reviewed = await liveRecord(database, input)

    if (reviewed?.state === "submitted") {
      return saveReview(database, actor, reviewed, input)
    }
  }

  const columnWriter = await columnWriterOf(database, actor, input)

  if (columnWriter) {
    return saveColumns(database, actor, input, columnWriter)
  }

  await assertMay(database, actor, input.projectId, input.toolId, "write")

  const expected = input.expectedUpdatedAt
  const existing = await liveRecord(database, input)

  const values = await withLoggedBy(
    database,
    actor,
    input.toolId,
    assertValid(input.toolId, input.values, { forSubmit: false }),
    existing?.payload
  )

  if (!existing && expected) {
    throw new RecordNotFoundError(
      `${input.toolId} no longer has a record for this cycle`
    )
  }

  if (!existing) {
    const first = keepReviewed(
      input.toolId,
      undefined,
      keepReadOnly(input.toolId, undefined, values)
    )

    try {
      return await createRecord(
        database,
        actor,
        {
          projectId: input.projectId,
          toolId: input.toolId,
          cycle: input.cycle,
          payload: first,
        },
        transport
      )
    } catch (error) {
      const created =
        error instanceof ToolNotAvailableError &&
        (await liveRecord(database, input))

      if (created) {
        throw await staleError(database, actor, created)
      }

      throw error
    }
  }

  if (!expected) {
    throw await staleError(database, actor, existing)
  }

  const saved = await database.transaction(async (transaction) => {
    await assertProjectActive(transaction, existing.projectId)

    const current = await lockRecord(transaction, existing.id)

    if (current.updatedAt.getTime() !== expected.getTime()) {
      throw await staleError(transaction, actor, current)
    }

    const written = await writeDraft(transaction, actor, current, values)

    return {
      written,
      emails: await announceRows(transaction, actor, current.payload, written),
    }
  })

  await sendNotificationEmails(database, saved.emails, transport)

  return saved.written
}

// The tool's column writers when the person is one, such as D6.7's LD.
async function columnWriterOf(
  database: Pick<Database, "select">,
  actor: string,
  input: Pick<DraftSave, "projectId" | "toolId">
) {
  if (actor === systemActor || !tools.getTool(input.toolId)?.columnWriters) {
    return undefined
  }

  return columnsWrittenBy(
    input.toolId,
    await rolesOn(database, actor, input.projectId)
  )
}

// Saves a column writer's changes to the columns they keep, such as the
// LD's ticket statuses on D6.7: only on a draft a writer started, and
// nothing else on it changes (column-writers.ts). Refused with
// StaleRecordError, as a writer's save is, when the record changed since
// the screen opened.
async function saveColumns(
  database: Database,
  actor: string,
  input: DraftSave,
  rule: NonNullable<ToolDefinition["columnWriters"]>
): Promise<ToolRecord> {
  if (await haltedFor(database, input.projectId, input.toolId)) {
    throw new PermissionDeniedError(
      `Work is halted on this project, so ${input.toolId} cannot be changed`
    )
  }

  const existing = await liveRecord(database, input)
  const expected = input.expectedUpdatedAt

  if (!existing) {
    throw new PermissionDeniedError(
      `${input.toolId} must be started by its writers first`
    )
  }

  if (!expected) {
    throw await staleError(database, actor, existing)
  }

  const sent = assertValid(input.toolId, input.values, { forSubmit: false })

  return database.transaction(async (transaction) => {
    await assertProjectActive(transaction, existing.projectId)

    const current = await lockRecord(transaction, existing.id)

    if (current.updatedAt.getTime() !== expected.getTime()) {
      throw await staleError(transaction, actor, current)
    }

    if (current.state !== "draft") {
      throw new RecordNotEditableError(
        `A ${current.state} record cannot be edited`
      )
    }

    const payload = withWrittenColumns(
      current.toolId,
      rule,
      current.payload,
      sent
    )

    if (payload === current.payload) {
      return current
    }

    const [updated] = await transaction
      .update(toolRecords)
      .set({ payload, updatedAt: nextUpdatedAt(current) })
      .where(eq(toolRecords.id, current.id))
      .returning(columns)

    await writeAudit(
      transaction,
      {
        recordId: current.id,
        projectId: current.projectId,
        actor,
        action: "updated",
      },
      payloadChanges(current.payload, payload)
    )

    return updated!
  })
}

// Saves the approver's answers to the fields only they fill
// (`reviewFields`) on a submitted record, such as the HE's conflict check on
// D4.2. Nothing else on the record changes, and whoever submitted it may not
// answer. Refused with StaleRecordError, as a draft's save is, when the
// record changed since the screen opened.
async function saveReview(
  database: Database,
  actor: string,
  record: ToolRecord,
  input: DraftSave
): Promise<ToolRecord> {
  await assertMay(database, actor, record.projectId, record.toolId, "approve")

  // Only whoever gives the approving signature answers, such as the HE. A
  // review decided by a select, such as P2.1's, is answered by whoever may
  // approve it.
  const turn = reviewingTurn(record.toolId)

  if (turn) {
    if (isSigned(record.payload, turn)) {
      throw new RecordNotEditableError("The review is already signed")
    }

    const signers = signatureField(record.toolId, turn)?.signedBy ?? []
    const held = await rolesOn(database, actor, record.projectId)

    if (!signers.some((role) => held.includes(role))) {
      throw new PermissionDeniedError(
        `Only ${signers.join(", ")} may answer this review`
      )
    }
  }

  if (record.submittedBy === actor) {
    throw new SelfApprovalError(
      "The person who submitted this record cannot review it"
    )
  }

  const values = assertValid(input.toolId, input.values, { forSubmit: false })
  const expected = input.expectedUpdatedAt

  return database.transaction(async (transaction) => {
    await assertProjectActive(transaction, record.projectId)

    const current = await lockRecord(transaction, record.id)

    if (
      current.state !== "submitted" ||
      !expected ||
      current.updatedAt.getTime() !== expected.getTime()
    ) {
      throw await staleError(transaction, actor, current)
    }

    const payload = withReview(
      current.toolId,
      current.payload,
      keepReadOnly(current.toolId, current.payload, values)
    )

    if (isDeepStrictEqual(payload, current.payload)) {
      return current
    }

    const [updated] = await transaction
      .update(toolRecords)
      .set({ payload, updatedAt: nextUpdatedAt(current) })
      .where(eq(toolRecords.id, current.id))
      .returning(columns)

    await writeAudit(
      transaction,
      {
        recordId: current.id,
        projectId: current.projectId,
        actor,
        action: "updated",
        reason: "Reviewed",
      },
      payloadChanges(current.payload, payload)
    )

    return updated!
  })
}

// Sends a complete draft to be approved, and records who submitted it. The
// people who may approve the tool are notified in the same transaction, and
// emailed once it commits.
export async function submitRecord(
  database: Database,
  actor: string,
  recordId: string,
  transport?: Transport
): Promise<ToolRecord> {
  return transitionRecord(database, actor, recordId, "submitted", transport)
}

// Tells whoever signs each `askedOnStart` signature the project asks for,
// once its record is started, such as the FO on a negotiated D2.10.
async function askOnStart(
  transaction: Transaction,
  actor: string,
  record: ToolRecord
): Promise<PendingEmail[]> {
  const off = await fieldsOff(
    transaction,
    record.projectId,
    record.toolId,
    record.payload
  )

  const emails: PendingEmail[] = []

  for (const field of tools.getTool(record.toolId)?.fields ?? []) {
    if (
      field.type !== "signature" ||
      !field.askedOnStart ||
      off.has(field.key)
    ) {
      continue
    }

    emails.push(
      ...(await notifySignatureNeeded(transaction, actor, record, {
        label: field.label,
        signedBy: field.signedBy ?? [],
      }))
    )
  }

  return emails
}

// Asks each person the record's rows pick to sign their row, such as each
// technician on a submitted D8.3, in the app, and returns the emails to send
// once the transaction commits. A row already signed asks nobody.
async function askRowSigners(
  transaction: Transaction,
  actor: string,
  record: ToolRecord
): Promise<PendingEmail[]> {
  return notifyRowSignaturesNeeded(
    transaction,
    actor,
    record,
    unsignedRows(record.toolId, record.payload).map((row) => ({
      signer: row.signer,
      label: rowSignatureLabel(record.toolId, row),
    }))
  )
}

// Asks whoever signs next on a record signed in turn, in the app, and returns
// the emails to send once the transaction commits.
export async function askNextSignature(
  transaction: Transaction,
  actor: string,
  record: ToolRecord
): Promise<PendingEmail[]> {
  const next = nextTurn(record.toolId, record.payload)

  return next
    ? notifySignatureNeeded(transaction, actor, record, {
        label: next.label,
        signedBy: next.signedBy ?? [],
      })
    : []
}

// A signature signed in turn is signed once the record is submitted, or, for
// a tool signed from a field, once the system fills it, only when every one
// before it is signed. The approving one is never signed by whoever
// submitted the record, as with Approve.
function assertTurn(current: ToolRecord, fieldKey: string, actor: string) {
  const turns = turnsOf(current.toolId)!
  const next = nextTurn(current.toolId, current.payload)
  const field = signatureField(current.toolId, fieldKey)!

  const onDraft = "from" in turns

  if (current.state === "draft" && !onDraft) {
    throw new RecordNotEditableError(
      `${field.label} is signed once the record is submitted`
    )
  }

  if (
    current.state === "draft" &&
    !turnsOpen(current.toolId, "draft", current.payload)
  ) {
    throw new RecordNotEditableError(`${field.label} is signed once it is sent`)
  }

  const signable = onDraft ? ["draft"] : ["submitted", "approved"]

  if (!signable.includes(current.state)) {
    throw new RecordNotEditableError(
      `A ${current.state} record cannot be signed`
    )
  }

  if (next?.key !== fieldKey) {
    throw new InvalidTransitionError(
      next
        ? `${field.label} is signed after ${next.label}`
        : `${field.label} is already signed`
    )
  }

  if (
    fieldKey === approvingTurn(current.toolId) &&
    current.submittedBy === actor
  ) {
    throw new SelfApprovalError(
      "The person who submitted this record cannot approve it"
    )
  }
}

// After a signature signed in turn: the approving one approves the record,
// the last one locks it, and otherwise whoever signs next is asked. The last
// signature of a tool signed from a field locks its draft straight away:
// nobody approves it.
async function afterTurn(
  transaction: Transaction,
  actor: string,
  record: ToolRecord,
  fieldKey: string,
  outbox: PendingEmail[]
): Promise<ToolRecord> {
  await clearSignatureNeeded(transaction, record.id)

  const approved =
    fieldKey === approvingTurn(record.toolId)
      ? await move(transaction, actor, record, "approved", outbox)
      : record

  if (nextTurn(approved.toolId, approved.payload)) {
    outbox.push(...(await askNextSignature(transaction, actor, approved)))

    return approved
  }

  if (approved.state === "draft") {
    return lockDraftIn(transaction, actor, approved.id, {}, outbox)
  }

  return move(transaction, actor, approved, "locked", outbox)
}

// Who may sign a signature field now, before anything is read under lock:
// only a person holding one of the roles the field names, whatever access
// they have to the rest of the record, on a project at work that asks for
// the field. The approving signature needs the right to approve.
async function signerChecks(
  database: Database,
  actor: string,
  recordId: string,
  fieldKey: string
) {
  const record = await loadRecord(database, recordId)
  const field = signatureField(record.toolId, fieldKey)

  if (!field) {
    throw new ValidationError([
      { field: fieldKey, message: "Not a signature field of this tool" },
    ])
  }

  const signers = field.signedBy ?? []
  const held = await rolesOn(database, actor, record.projectId)

  if (!signers.some((role) => held.includes(role))) {
    throw new PermissionDeniedError(
      `Only ${signers.join(", ")} may sign ${field.label}`
    )
  }

  if (await haltedFor(database, record.projectId, record.toolId)) {
    throw new PermissionDeniedError(
      `Work is halted on this project, so ${record.toolId} cannot be signed`
    )
  }

  if (
    (
      await fieldsOff(database, record.projectId, record.toolId, record.payload)
    ).has(fieldKey)
  ) {
    throw new ValidationError([
      { field: fieldKey, message: "This project does not ask for it" },
    ])
  }

  const turns = turnsOf(record.toolId)
  const inTurn = turns?.order.includes(fieldKey) ?? false

  // The approving signature is an approval, so it needs the right to approve.
  if (approvingTurn(record.toolId) === fieldKey) {
    await assertMay(database, actor, record.projectId, record.toolId, "approve")
  }

  return { record, field, turns, inTurn }
}

// Whether the record, read under lock, may take the signature now: its turn,
// a complete record where the turns are `checked`, and the answers the
// signature waits for.
async function assertSignableNow(
  transaction: Transaction,
  current: ToolRecord,
  {
    field,
    fieldKey,
    actor,
    turns,
    inTurn,
  }: Awaited<ReturnType<typeof signerChecks>> & {
    fieldKey: string
    actor: string
  }
) {
  if (inTurn) {
    assertTurn(current, fieldKey, actor)

    // A draft signed in turn with `checked` must be what a submit would
    // take, such as D7.3's RFQ with its vendor, dates and an item.
    if (turns && "from" in turns && turns.checked) {
      await assertSubmittable(transaction, current)
    }

    // The approver's own answers must be given before they approve.
    const unanswered =
      fieldKey === reviewingTurn(current.toolId)
        ? unmetReview(current.toolId, current.payload)
        : []

    if (unanswered.length > 0) {
      throw new ValidationError(unanswered)
    }

    // D8.6's QA Officer and Lead Engineer sign only with the rework row
    // Done, no batch held and every traveler approved.
    const open =
      current.toolId === COMPLETION_NOTICE
        ? await completionSignErrors(
            transaction,
            current.projectId,
            current.payload
          )
        : []

    if (open.length > 0) {
      throw new ValidationError(open)
    }
  } else if (current.state !== "draft" && current.state !== "submitted") {
    throw new RecordNotEditableError(
      `A ${current.state} record cannot be signed`
    )
  }

  // The answers the signature waits for, such as D6.10's vault question
  // answered Yes before the HE countersigns.
  // A table's column needs the option on every row, such as D9.1's checks
  // all Pass, naming the rows short of it.
  const unmet = field.signWhen
    ? unmetSubmitRules(
        current.toolId,
        current.payload,
        new Map(),
        field.signWhen
      )
    : []

  if (unmet.length > 0) {
    throw new ValidationError(unmet)
  }
}

// The drawing of a signature given on site must be a picture the person
// holding the screen uploaded to the project.
async function assertOwnDrawing(
  database: Database,
  actor: string,
  projectId: string,
  drawing: string
) {
  const id = fileIdOf(drawing)

  const [file] = id
    ? await database
        .select({ contentType: files.contentType })
        .from(files)
        .where(
          and(
            eq(files.id, id),
            eq(files.projectId, projectId),
            eq(files.uploadedBy, actor)
          )
        )
    : []

  if (!file?.contentType.startsWith("image/")) {
    throw new ValidationError([
      { field: "drawing", message: "Draw the signature again" },
    ])
  }
}

// Whether the person may sign the field now, with the same checks as
// signing, such as D11.1's driver: the pad opens only for a record that
// can take the signature. Changes nothing.
export async function checkSignature(
  database: Database,
  actor: string,
  recordId: string,
  fieldKey: string
): Promise<ToolRecord> {
  const checks = await signerChecks(database, actor, recordId, fieldKey)

  return database.transaction(async (transaction) => {
    await assertProjectActive(transaction, checks.record.projectId)

    const current = await lockRecord(transaction, recordId)

    await assertSignableNow(transaction, current, {
      ...checks,
      fieldKey,
      actor,
    })

    return current
  })
}

// What the pad sent for a signature given on site, such as D11.1's driver's
// or a D11.3 operator's: the name trimmed, and never blank, whoever calls.
// Refused for a signature given in the app, and needed for one on site.
function onSiteGiven(
  given: OnSiteInput | undefined,
  onSite: boolean,
  at: { field: string; row?: number; column?: string }
): OnSiteInput | undefined {
  const parsed = given
    ? onSiteInput.safeParse({ name: given.name, drawing: given.drawing }).data
    : undefined

  if (given && !parsed) {
    throw new ValidationError([{ ...at, message: "Type the signer's name" }])
  }

  if (onSite && !parsed) {
    throw new ValidationError([
      { ...at, message: "Draw the signature and type the signer's name" },
    ])
  }

  if (!onSite && parsed) {
    throw new ValidationError([
      { ...at, message: "Signed by the person signed in" },
    ])
  }

  return parsed
}

// Writes who signed and when into a signature field of a draft or submitted
// record (signerChecks, assertSignableNow). A tool signed in turn takes its
// signatures after submit, one after another (assertTurn). A signature given
// on site (`onSite`), such as D11.1's driver's, takes the name typed and the
// drawing uploaded, and keeps whose screen it was. With `updatedAt`, the
// record its signer was shown, a record changed since is refused with
// StaleRecordError, so nobody signs for what they have not seen.
export async function signField(
  database: Database,
  actor: string,
  recordId: string,
  fieldKey: string,
  transport?: Transport,
  given?: OnSiteInput & { updatedAt?: string }
): Promise<ToolRecord> {
  const checks = await signerChecks(database, actor, recordId, fieldKey)
  const { record, field, inTurn } = checks

  const onSite = onSiteGiven(given, field.onSite === true, { field: fieldKey })

  if (onSite) {
    await assertOwnDrawing(database, actor, record.projectId, onSite.drawing)
  }

  const outbox: PendingEmail[] = []

  const signed = await database.transaction(async (transaction) => {
    await assertProjectActive(transaction, record.projectId)

    const current = await lockRecord(transaction, recordId)

    if (
      given?.updatedAt !== undefined &&
      current.updatedAt.toISOString() !== given.updatedAt
    ) {
      throw await staleError(transaction, actor, current)
    }

    await assertSignableNow(transaction, current, {
      ...checks,
      fieldKey,
      actor,
    })

    const signedAt = new Date().toISOString()

    const payload = setBySigning(current.toolId, fieldKey, {
      ...current.payload,
      [fieldKey]: onSite
        ? {
            signedBy: onSite.name,
            signedAt,
            drawing: onSite.drawing,
            heldBy: actor,
          }
        : { signedBy: actor, signedAt },
    })

    const [updated] = await transaction
      .update(toolRecords)
      .set({ payload, updatedAt: nextUpdatedAt(current) })
      .where(eq(toolRecords.id, recordId))
      .returning(columns)

    await writeAudit(
      transaction,
      {
        recordId,
        projectId: current.projectId,
        actor,
        action: "updated",
        reason: onSite ? `Signed on site by ${onSite.name}` : "Signed",
      },
      payloadChanges(current.payload, payload)
    )

    return inTurn
      ? afterTurn(transaction, actor, updated!, fieldKey, outbox)
      : updated!
  })

  await sendNotificationEmails(database, outbox, transport)

  return signed
}

// Signs one row's signature, given with Sign in the row. A row its own
// person signs, such as a technician's row of D8.3's attendance: only the
// person the row picks (`signedByColumn`), matched by name, who must read
// the tool; only once the record is submitted; and each row once. The last
// row of the tool's `locksWhenRowsSigned` table signed locks the record:
// nobody approves it. With `submittedAt`, the submission the screen showed,
// a record withdrawn and submitted again since is refused with
// StaleRecordError, so nobody signs rows they have not seen. Another row
// signed in between is no change to theirs. A sign-off a role gives on the
// draft, such as D8.1's finished task, is signOff's, checked against the
// screen's `updatedAt`.
export async function signRow(
  database: Database,
  actor: string,
  recordId: string,
  cell: RowSignature,
  {
    submittedAt,
    updatedAt,
    transport,
    onSite: given,
  }: {
    submittedAt?: string | null
    updatedAt?: string
    transport?: Transport
    // A sign-off given on site, such as a D11.3 operator's: the name typed
    // and the drawing uploaded.
    onSite?: OnSiteInput
  } = {}
): Promise<ToolRecord> {
  const record = await loadRecord(database, recordId)

  const table = rowSignatureTables(record.toolId).find(
    ({ table: each }) => each.key === cell.field
  )

  const column = table?.columns.find((each) => each.key === cell.column)

  if (!table || !column) {
    throw new ValidationError([
      { field: cell.field, message: "Not a signature column of this tool" },
    ])
  }

  await assertMay(database, actor, record.projectId, record.toolId, "read")

  if (await haltedFor(database, record.projectId, record.toolId)) {
    throw new PermissionDeniedError(
      `Work is halted on this project, so ${record.toolId} cannot be signed`
    )
  }

  const onSite = onSiteGiven(given, column.onSite === true, cell)

  if (column.signedBy !== undefined) {
    return signOff(database, actor, record, {
      cell,
      column,
      table: table.table,
      updatedAt,
      onSite,
    })
  }

  const [person] = await database
    .select({ name: people.name })
    .from(people)
    .where(eq(people.id, actor))

  const label = rowSignatureLabel(record.toolId, cell)
  const outbox: PendingEmail[] = []

  const signed = await database.transaction(async (transaction) => {
    await assertProjectActive(transaction, record.projectId)

    const current = await lockRecord(transaction, recordId)

    if (
      submittedAt !== undefined &&
      (current.submittedAt?.toISOString() ?? null) !== submittedAt
    ) {
      throw await staleError(transaction, actor, current)
    }

    if (current.state === "draft") {
      throw new RecordNotEditableError(
        `${label} is signed once the record is submitted`
      )
    }

    if (current.state !== "submitted") {
      throw new RecordNotEditableError(
        `A ${current.state} record cannot be signed`
      )
    }

    const rows = rowsOf(current.payload, cell.field)
    const row = rows[cell.row]

    if (!row) {
      throw new ValidationError([
        { field: cell.field, message: `${label} is not on the record` },
      ])
    }

    if (isSignedCell(row[cell.column])) {
      throw new InvalidTransitionError(`${label} is already signed`)
    }

    const signer = z
      .string()
      .trim()
      .catch("")
      .parse(row[column.signedByColumn ?? ""])

    if (!person || signer !== person.name) {
      throw new PermissionDeniedError(
        `Only ${signer || "the person this row names"} may sign ${label}`
      )
    }

    const payload = {
      ...current.payload,
      [cell.field]: rows.map((each, index) =>
        index === cell.row
          ? {
              ...each,
              [cell.column]: {
                signedBy: actor,
                signedAt: new Date().toISOString(),
              },
            }
          : each
      ),
    }

    const [updated] = await transaction
      .update(toolRecords)
      .set({ payload, updatedAt: nextUpdatedAt(current) })
      .where(eq(toolRecords.id, recordId))
      .returning(columns)

    await writeAudit(
      transaction,
      {
        recordId,
        projectId: current.projectId,
        actor,
        action: "updated",
        reason: "Signed",
      },
      payloadChanges(current.payload, payload)
    )

    // Their notice goes once they have no row left to sign, such as the WS
    // signing each of D8.4's stages.
    const theirsLeft = unsignedRows(current.toolId, payload).some(
      (each) => each.signer === signer
    )

    if (!theirsLeft) {
      await clearSignatureNeededFor(transaction, recordId, actor)
    }

    const locks = tools.getTool(current.toolId)?.locksWhenRowsSigned

    if (
      locks !== cell.field ||
      unsignedRows(current.toolId, payload, locks).length > 0
    ) {
      return updated!
    }

    await clearSignatureNeeded(transaction, recordId)

    const approved = await move(
      transaction,
      actor,
      updated!,
      "approved",
      outbox
    )

    return move(transaction, actor, approved, "locked", outbox)
  })

  await sendNotificationEmails(database, outbox, transport)

  return signed
}

// Signs off one row of a draft for a role, such as the Workshop
// Supervisor's sign-off of a D8.1 task marked Done: only a holder of one of
// the column's `signedBy` roles, only while the record is a draft, only on a
// row whose answer lets it (`signableWhen`), and each row once. With
// `updatedAt`, the record the screen showed, a draft saved since is refused
// with StaleRecordError, so nobody signs off a row they have not seen.
async function signOff(
  database: Database,
  actor: string,
  record: ToolRecord,
  {
    cell,
    column,
    table,
    updatedAt,
    onSite,
  }: {
    cell: RowSignature
    column: SignatureColumn
    table: TableField
    updatedAt?: string
    onSite?: OnSiteInput
  }
): Promise<ToolRecord> {
  const label = rowSignatureLabel(record.toolId, cell)
  const signers = column.signedBy ?? []
  const held = await rolesOn(database, actor, record.projectId)

  if (!signers.some((role) => held.includes(role))) {
    throw new PermissionDeniedError(
      `Only ${signers.join(", ")} may sign ${label}`
    )
  }

  if (onSite) {
    await assertOwnDrawing(database, actor, record.projectId, onSite.drawing)
  }

  return database.transaction(async (transaction) => {
    await assertProjectActive(transaction, record.projectId)

    const current = await lockRecord(transaction, record.id)

    if (current.state !== "draft") {
      throw new RecordNotEditableError(
        `${label} is signed while the record is a draft`
      )
    }

    if (
      updatedAt !== undefined &&
      current.updatedAt.getTime() !== new Date(updatedAt).getTime()
    ) {
      throw await staleError(transaction, actor, current)
    }

    const rows = rowsOf(current.payload, cell.field)
    const row = rows[cell.row]

    if (!row) {
      throw new ValidationError([
        { field: cell.field, message: `${label} is not on the record` },
      ])
    }

    if (isSignedCell(row[cell.column])) {
      throw new InvalidTransitionError(`${label} is already signed`)
    }

    if (!signOffOpen(column, row)) {
      const when = column.signableWhen!

      const labelOf = (key: string) =>
        table.columns.find((each) => each.key === key)?.label ?? key

      throw new ValidationError([
        {
          ...cell,
          message:
            "filled" in when
              ? `Signed once ${new Intl.ListFormat("en-GB").format(when.filled.map(labelOf))} ${when.filled.length > 1 ? "are" : "is"} filled in`
              : `Signed once ${labelOf(when.column)} is ${when.is}`,
        },
      ])
    }

    // One given on site keeps the name typed and the drawing, and whose
    // screen it was.
    const signedAt = new Date().toISOString()

    const given: JsonObject = onSite
      ? {
          signedBy: onSite.name,
          signedAt,
          drawing: onSite.drawing,
          heldBy: actor,
        }
      : { signedBy: actor, signedAt }

    // Such as D8.4's stage before the one above it is signed off, or its
    // coat before a locked D8.5 clears the batch.
    const waits =
      signOffWaits(current.toolId, current.payload, cell) ??
      (current.toolId === ROUTING_TRAVELER
        ? await coatingClearedError(
            transaction,
            current.projectId,
            current.payload,
            cell.row
          )
        : undefined)

    if (waits) {
      throw new ValidationError([{ ...cell, message: waits }])
    }

    const payload = {
      ...current.payload,
      [cell.field]: rows.map((each, index) =>
        index === cell.row
          ? {
              ...each,
              [cell.column]: given,
            }
          : each
      ),
    }

    const [updated] = await transaction
      .update(toolRecords)
      .set({ payload, updatedAt: nextUpdatedAt(current) })
      .where(eq(toolRecords.id, record.id))
      .returning(columns)

    await writeAudit(
      transaction,
      {
        recordId: record.id,
        projectId: current.projectId,
        actor,
        action: "updated",
        reason: "Signed",
      },
      payloadChanges(current.payload, payload)
    )

    return updated!
  })
}

// Approves a submitted record and locks it in one transaction, since the next
// tool opens when this one is locked. The person who submitted it may not
// approve it, even when they also hold a role that approves: the check is on
// the person. Every signature field must be signed.
export async function approveRecord(
  database: Database,
  actor: string,
  recordId: string,
  transport?: Transport
): Promise<ToolRecord> {
  const record = await loadRecord(database, recordId)

  // A tool locked by its rows' signatures, such as D8.3, has no approval.
  const rowsSigned = rowSignatureTables(record.toolId).find(
    ({ table }) =>
      table.key === tools.getTool(record.toolId)?.locksWhenRowsSigned
  )

  if (rowsSigned) {
    throw new InvalidTransitionError(
      `${record.toolId} locks once every row of ${rowsSigned.table.label} is signed`
    )
  }

  await assertMay(database, actor, record.projectId, record.toolId, "approve")

  const turns = turnsOf(record.toolId)

  const approves = approvingTurn(record.toolId)

  if (turns && approves) {
    const approving = signatureField(record.toolId, approves)!

    throw new InvalidTransitionError(
      `${record.toolId} is approved by signing ${approving.label}`
    )
  }

  const outbox: PendingEmail[] = []

  const locked = await database.transaction(async (transaction) => {
    await assertProjectActive(transaction, record.projectId)

    const current = await lockRecord(transaction, recordId)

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

    // A D8.4 batch held by a D8.5 locked since it was submitted is not
    // approved until a later inspection clears it.
    if (current.toolId === ROUTING_TRAVELER) {
      const { errors } = await routingTravelerOnSubmit(
        transaction,
        current.projectId,
        current.payload
      )

      if (errors.length > 0) {
        throw new ValidationError(errors)
      }
    }

    const approved = await move(transaction, actor, current, "approved", outbox)

    return move(transaction, actor, approved, "locked", outbox)
  })

  await sendNotificationEmails(database, outbox, transport)

  return locked
}

export class SendBackReasonError extends Error {}

// A select's answer or a text, or nothing when the record holds neither.
const answer = z.string().catch("")

// What a review decided by a select (`reviewDecides`), such as P2.1's
// Overall Decision, needs before the approver acts: every review answer, and
// the decision that matches the step, Approve on the approving option and
// Send back on any other, with the reason. Returns the reason.
function assertDecided(
  tool: ToolDefinition,
  payload: JsonObject,
  step: "approve" | "sendBack"
): string {
  const decides = tool.reviewDecides!
  const unanswered = unmetReview(tool.id, payload)

  if (unanswered.length > 0) {
    throw new ValidationError(unanswered)
  }

  const decision = answer.parse(payload[decides.field])
  const label = tool.fields.find((field) => field.key === decides.field)?.label

  if (step === "approve" && decision !== decides.approve) {
    throw new InvalidTransitionError(
      `${label} is ${decision}: send it back, or choose ${decides.approve}`
    )
  }

  if (step === "sendBack" && decision === decides.approve) {
    throw new InvalidTransitionError(
      `${label} is ${decides.approve}: approve it, or choose another decision`
    )
  }

  const said = answer.parse(payload[decides.reason]).trim()

  if (step === "sendBack" && said === "") {
    const named = tool.fields.find((field) => field.key === decides.reason)

    throw new ValidationError([
      {
        field: decides.reason,
        message: `${named?.label ?? "A reason"} is needed to send it back`,
      },
    ])
  }

  return said
}

// The approver returns a submitted record to its writer as a draft, saying
// why. The reason is kept on the audit line, and whoever submitted it is told
// on their dashboard. The payload stays as submitted, so the writer carries on
// from it. A review answered so that it sends earlier work back, such as
// D3.8 with the funds short, is locked instead, as this iteration, which
// reopens that work (`sendsBackTo`) with the reason.
export async function sendBackRecord(
  database: Database,
  actor: string,
  recordId: string,
  reason: string,
  transport?: Transport
): Promise<ToolRecord> {
  const record = await loadRecord(database, recordId)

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

    const current = await lockRecord(transaction, recordId)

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

    // A tool that keeps the approver's decision records it was sent back.
    const decided = await decisionValues(
      transaction,
      current,
      actor,
      "sendBack"
    )

    const payload = { ...current.payload, ...decided }

    const [returned] = await transaction
      .update(toolRecords)
      .set({
        state: "draft",
        updatedAt: nextUpdatedAt(current),
        ...(Object.keys(decided).length > 0 && { payload }),
      })
      .where(eq(toolRecords.id, recordId))
      .returning(columns)

    if (Object.keys(decided).length > 0) {
      await writeAudit(
        transaction,
        {
          recordId,
          projectId: current.projectId,
          actor,
          action: "updated",
          reason: "The approver's decision",
        },
        payloadChanges(current.payload, payload)
      )
    }

    await writeAudit(
      transaction,
      {
        recordId,
        projectId: current.projectId,
        actor,
        action: "transitioned",
        reason: said,
      },
      [stateChange(current.state, "draft")]
    )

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

    return returned!
  })

  await sendNotificationEmails(database, outbox, transport)

  return moved
}

// The person who submitted a record takes it back as a draft before anyone
// approves it, to fix it and submit it again. Nobody else may, and it is not a
// review, so the iteration stays the same. The audit line says who and when,
// with no reason, so the draft is not shown as sent back. The approvers'
// "waiting for your approval" notifications for it are marked read.
export async function withdrawRecord(
  database: Database,
  actor: string,
  recordId: string
): Promise<ToolRecord> {
  const record = await loadRecord(database, recordId)

  await assertMay(database, actor, record.projectId, record.toolId, "write")

  return database.transaction(async (transaction) => {
    await assertProjectActive(transaction, record.projectId)

    const current = await lockRecord(transaction, recordId)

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

    const [returned] = await transaction
      .update(toolRecords)
      .set({ state: "draft", updatedAt: nextUpdatedAt(current) })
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

    await clearApprovalNeeded(transaction, recordId)
    await clearSignatureNeeded(transaction, recordId)

    return returned!
  })
}

// Why the record was last sent back, while it is still the draft that came
// back: once it is submitted again, the reason has been dealt with.
export async function sentBackReason(
  database: Pick<Database, "select">,
  record: { id: string; state: RecordState }
): Promise<string | null> {
  if (record.state !== "draft") {
    return null
  }

  const [line] = await database
    .select({ reason: auditLog.reason, newValue: auditLog.newValue })
    .from(auditLog)
    .where(
      and(
        eq(auditLog.recordId, record.id),
        eq(auditLog.action, "transitioned"),
        eq(auditLog.field, "state")
      )
    )
    .orderBy(desc(auditLog.createdAt))
    .limit(1)

  return line?.newValue === "draft" && line.reason ? line.reason : null
}

// Locks a draft at once, with no one to approve it: D1.4 once its email has
// gone, and D1.1 the moment the client's form comes in. The draft takes the
// system's values, if any, and moves to approved and locked in the caller's
// transaction, so the next tools open as with any lock. Nobody submitted it,
// so the document control block names the project's writer as the one who
// prepared it. A record already locked is returned as it is, so a second call
// after a first that finished does no harm.
export async function lockDraftIn(
  transaction: Transaction,
  actor: string,
  recordId: string,
  systemValues: JsonObject = {},
  outbox: PendingEmail[] = []
): Promise<ToolRecord> {
  const current = await lockRecord(transaction, recordId)

  if (current.state === "locked") {
    return current
  }

  await assertProjectActive(transaction, current.projectId)

  if (current.state !== "draft") {
    throw new InvalidTransitionError(
      `A ${current.state} record cannot be locked straight away`
    )
  }

  const payload = { ...current.payload, ...systemValues }
  const now = new Date()

  const [approved] = await transaction
    .update(toolRecords)
    .set({
      state: "approved",
      payload,
      updatedAt: nextUpdatedAt(current),
      approvedBy: actor,
      approvedAt: now,
    })
    .where(eq(toolRecords.id, current.id))
    .returning(columns)

  if (!isDeepStrictEqual(payload, current.payload)) {
    await writeAudit(
      transaction,
      {
        recordId: current.id,
        projectId: current.projectId,
        actor,
        action: "updated",
        reason: "Filled in by the system",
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
      reason: "Locked without approval",
    },
    [stateChange("draft", "approved")]
  )

  return move(transaction, actor, approved!, "locked", outbox)
}

// D1.4's Send, after the email has gone. The caller checks the permission.
export async function lockSentDraft(
  database: Database,
  actor: string,
  recordId: string,
  systemValues: JsonObject
): Promise<ToolRecord> {
  return database.transaction((transaction) =>
    lockDraftIn(transaction, actor, recordId, systemValues)
  )
}

// Writes system-filled values, such as D1.4's delivery status, inside the
// caller's transaction, with an audit line for each change. On a locked record
// (the default) the record stays locked: these fields are never typed, so
// locking does not freeze them. On a draft, such as D1.5 while the client
// chooses a time, a read-only table may be written too, and so may the
// fields named in `sentText`: text the person wrote that a send fills in, such
// as the date in D2.8's script once its invite goes. Any other field is
// refused. A null value removes the field.
export async function setSystemValues(
  transaction: Transaction,
  actor: string,
  recordId: string,
  systemValues: Record<string, JsonObject[string] | null>,
  reason: string,
  state: "locked" | "draft" = "locked",
  sentText: readonly string[] = []
): Promise<ToolRecord> {
  const current = await lockRecord(transaction, recordId)

  const systemFilled = new Set(
    (tools.getTool(current.toolId)?.fields ?? []).flatMap((field) =>
      field.systemFilled ||
      (state === "draft" && field.type === "table" && field.readOnly) ||
      (state === "draft" &&
        sentText.includes(field.key) &&
        (field.type === "text" || field.type === "longText"))
        ? [field.key]
        : []
    )
  )

  const refused = Object.keys(systemValues).filter(
    (key) => !systemFilled.has(key)
  )

  if (refused.length > 0) {
    throw new ValidationError(
      refused.map((field) => ({
        field,
        message: "Not filled in by the system, so it cannot be set here",
      }))
    )
  }

  if (current.state !== state) {
    throw new InvalidTransitionError(
      state === "locked"
        ? `A ${current.state} record has no system values to fill in yet`
        : `A ${current.state} record cannot be changed here`
    )
  }

  // A draft is still being worked on, so it follows the same gate as any
  // edit. A locked record keeps every value it was locked with.
  if (state === "draft") {
    await assertProjectActive(transaction, current.projectId)
  } else if (Object.values(systemValues).some((value) => value === null)) {
    throw new ValidationError(
      Object.entries(systemValues).flatMap(([field, value]) =>
        value === null
          ? [{ field, message: "A locked record's value cannot be removed" }]
          : []
      )
    )
  }

  const payload: JsonObject = { ...current.payload }

  for (const [key, value] of Object.entries(systemValues)) {
    if (value === null) {
      delete payload[key]
    } else {
      payload[key] = value
    }
  }

  const changes = payloadChanges(current.payload, payload)

  if (changes.length === 0) {
    return current
  }

  const [updated] = await transaction
    .update(toolRecords)
    .set({ payload, updatedAt: nextUpdatedAt(current) })
    .where(eq(toolRecords.id, current.id))
    .returning(columns)

  await writeAudit(
    transaction,
    {
      recordId: current.id,
      projectId: current.projectId,
      actor,
      action: "updated",
      reason,
    },
    changes
  )

  return updated!
}

const tableRows = z.array(z.record(z.string(), z.unknown())).catch([])

// The payload with the cells this signature sets (`setOnSign`), such as
// D2.14's "PM received this notice" set to Done as the PM signs.
function setBySigning(
  toolId: string,
  fieldKey: string,
  payload: JsonObject
): JsonObject {
  const next: JsonObject = { ...payload }

  for (const field of tools.getTool(toolId)?.fields ?? []) {
    if (field.type !== "table") {
      continue
    }

    for (const rule of field.setOnSign ?? []) {
      if (rule.signature !== fieldKey) {
        continue
      }

      const rows = tableRows.parse(next[field.key]).map((row) => ({ ...row }))

      while (rows.length <= rule.row) {
        rows.push({})
      }

      rows[rule.row]![rule.column] = rule.is

      // SAFETY: rows of cells read from the payload, one cell changed.
      next[field.key] = rows as JsonObject[]
    }
  }

  return next
}

// The day as the record shows it, such as "18 Dec 2026"; UTC, also Ghana's.
const openedDay = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
})

// Keeps when the client first opens a locked record of a tool that asks
// (`clientOpenedAs`), as "Yes, 18 Dec 2026", such as D6.1 once its package
// is sent. Anyone else's open, or a later one, changes nothing.
export async function recordClientOpened(
  database: Database,
  actor: string,
  recordId: string,
  now = new Date()
): Promise<boolean> {
  const record = await loadRecord(database, recordId)
  const field = tools.getTool(record.toolId)?.clientOpenedAs

  if (!field || record.state !== "locked" || record.payload[field]) {
    return false
  }

  const held = await rolesOn(database, actor, record.projectId)

  if (!held.includes("Client")) {
    return false
  }

  return database.transaction(async (transaction) => {
    const current = await lockRecord(transaction, recordId)

    if (current.state !== "locked" || current.payload[field]) {
      return false
    }

    await setSystemValues(
      transaction,
      actor,
      recordId,
      { [field]: `Yes, ${openedDay.format(now)}` },
      "First opened by the client"
    )

    return true
  })
}

// Keeps when the person whose turn it is to sign first opens the record,
// once it can be signed, in the field their signature names (`viewedAs`),
// such as the client opening D2.11 once it is sent. Anyone else's open, or
// a second one, changes nothing.
export async function recordViewed(
  database: Database,
  actor: string,
  recordId: string,
  now = new Date()
): Promise<boolean> {
  const record = await loadRecord(database, recordId)
  const next = nextTurn(record.toolId, record.payload)
  const viewedAs = next?.viewedAs

  if (
    !next ||
    !viewedAs ||
    record.state !== "draft" ||
    record.payload[viewedAs] !== undefined ||
    !turnsOpen(record.toolId, record.state, record.payload)
  ) {
    return false
  }

  const held = await rolesOn(database, actor, record.projectId)

  if (!(next.signedBy ?? []).some((role) => held.includes(role))) {
    return false
  }

  return database.transaction(async (transaction) => {
    const current = await lockRecord(transaction, recordId)

    if (
      current.payload[viewedAs] !== undefined ||
      nextTurn(current.toolId, current.payload)?.key !== next.key ||
      !turnsOpen(current.toolId, current.state, current.payload)
    ) {
      return false
    }

    await setSystemValues(
      transaction,
      actor,
      recordId,
      { [viewedAs]: now.toISOString() },
      `${next.label}: first opened by the signer`,
      "draft"
    )

    return true
  })
}
