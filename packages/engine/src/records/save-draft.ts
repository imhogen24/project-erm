import type { ActionContext } from "../context"
import { isDeepStrictEqual } from "node:util"
import { and, eq, ne } from "drizzle-orm"

import type { Database } from "../db"
import { toolRecords, type JsonObject } from "../db/schema"
import { payloadChanges, writeAudit } from "../audit/audit"
import { PermissionDeniedError, rolesOn } from "../permissions/permissions"
import { assertProjectActive } from "../projects/projects"
import { systemActor } from "../system/system"
import type { ToolDefinition } from "../tools/define-tool"
import { tools } from "../tools/registry"
import { ToolNotAvailableError } from "../workflow/workflow"
import { keepReadOnly } from "./read-only"
import { keepReviewed, reviewKeys, withReview } from "./review"
import { columnsWrittenBy, withWrittenColumns } from "./column-writers"
import { withLoggedBy } from "./logged-by"
import { isSigned, reviewingTurn, signatureField } from "./signatures"
import { assertValid } from "./validate"
import { recordHooks } from "./hooks"
import { announceRows } from "./announcements"
import { assertPdfFiles } from "./pdf-files"
import { createRecord } from "./create-record"
import {
  type ToolRecord,
  columns,
  nextUpdatedAt,
  readOnlyNow,
  assertMay,
  unsafeLockRecord,
  staleError,
} from "./record"
import {
  RecordNotEditableError,
  RecordNotFoundError,
  SelfApprovalError,
} from "./record-errors"
import { writeDraft } from "./write-draft"

// `expectedUpdatedAt` is the `updatedAt` of the record the screen opened, or
// left out when the tool had no record yet.
type DraftSave = {
  projectId: string
  toolId: string
  cycle: number
  values: JsonObject
  expectedUpdatedAt?: Date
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

// Creates the tool's record for the cycle when it has none, if the workflow
// has the tool open, or saves over its draft. A save is refused with
// StaleRecordError, changing nothing, when the record is not the one the
// screen opened: someone created it, or saved it, in between. Saving never
// needs the whole form to be valid; only submitting does.
export async function saveDraft({
  ctx: { database, actor, transport },
  input,
}: {
  ctx: ActionContext
  input: DraftSave
}): Promise<ToolRecord> {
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

  await assertPdfFiles(database, input, values, existing?.payload)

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
      return await createRecord({
        ctx: { database, actor, transport },
        input: {
          projectId: input.projectId,
          toolId: input.toolId,
          cycle: input.cycle,
          payload: first,
        },
      })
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

    const current = await unsafeLockRecord(transaction, existing.id)

    if (current.updatedAt.getTime() !== expected.getTime()) {
      throw await staleError(transaction, actor, current)
    }

    const written = await writeDraft(transaction, actor, current, values)

    return {
      written,
      emails: await announceRows(transaction, actor, current.payload, written),
    }
  })

  await recordHooks().sendEmails?.(database, saved.emails, transport)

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
  if (await readOnlyNow(database, input.projectId, input.toolId)) {
    throw new PermissionDeniedError(
      `${input.toolId} cannot be changed on this project for now`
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

  await assertPdfFiles(database, input, sent, existing.payload)

  return database.transaction(async (transaction) => {
    await assertProjectActive(transaction, existing.projectId)

    const current = await unsafeLockRecord(transaction, existing.id)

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

  await assertPdfFiles(database, input, values, record.payload)

  const expected = input.expectedUpdatedAt

  return database.transaction(async (transaction) => {
    await assertProjectActive(transaction, record.projectId)

    const current = await unsafeLockRecord(transaction, record.id)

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
