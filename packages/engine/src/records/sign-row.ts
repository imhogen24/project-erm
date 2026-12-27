import type { ActionContext } from "../context"
import { eq } from "drizzle-orm"
import { z } from "zod"

import type { Database } from "../db"
import { people, toolRecords, type JsonObject } from "../db/schema"
import { payloadChanges, writeAudit } from "../audit/audit"
import { PermissionDeniedError, rolesOn } from "../permissions/permissions"
import {
  clearSignatureNeeded,
  clearSignatureNeededFor,
  type PendingEmail,
} from "../notifications/raise"
import { assertProjectActive } from "../projects/projects"
import type { TableField } from "../tools/define-tool"
import { tools } from "../tools/registry"
import {
  isSignedCell,
  rowSignatureLabel,
  rowSignatureTables,
  rowsOf,
  signOffOpen,
  signOffWaits,
  unsignedRows,
  type RowSignature,
  type SignatureColumn,
} from "./signatures"
import { ValidationError } from "./validate"
import type { OnSiteInput } from "../fields/on-site-signature"
import { recordHooks } from "./hooks"
import { move } from "./move-record"
import {
  type ToolRecord,
  columns,
  nextUpdatedAt,
  readOnlyNow,
  assertMay,
  unsafeLockRecord,
  unsafeLoadRecord,
  staleError,
} from "./record"
import { InvalidTransitionError, RecordNotEditableError } from "./record-errors"
import { assertOwnDrawing, onSiteGiven } from "./sign-checks"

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
export async function signRow({
  ctx: { database, actor, transport },
  input: { recordId, cell, submittedAt, updatedAt, onSite: given },
}: {
  ctx: ActionContext
  input: {
    recordId: string
    cell: RowSignature
    submittedAt?: string | null
    updatedAt?: string
    // A sign-off given on site, such as a D11.3 operator's: the name typed
    // and the drawing uploaded.
    onSite?: OnSiteInput
  }
}): Promise<ToolRecord> {
  const record = await unsafeLoadRecord(database, recordId)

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

  if (await readOnlyNow(database, record.projectId, record.toolId)) {
    throw new PermissionDeniedError(
      `${record.toolId} cannot be signed on this project for now`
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

  const label = rowSignatureLabel(record.toolId, cell, record.payload)
  const outbox: PendingEmail[] = []

  const signed = await database.transaction(async (transaction) => {
    await assertProjectActive(transaction, record.projectId)

    const current = await unsafeLockRecord(transaction, recordId)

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

  await recordHooks().sendEmails?.(database, outbox, transport)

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
  const label = rowSignatureLabel(record.toolId, cell, record.payload)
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

    const current = await unsafeLockRecord(transaction, record.id)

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
      (await recordHooks().signOffRefused?.(transaction, current, cell.row))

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
