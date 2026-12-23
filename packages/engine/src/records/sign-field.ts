import type { ActionContext } from "../context"
import { eq } from "drizzle-orm"

import { toolRecords, type JsonObject } from "../db/schema"
import { payloadChanges, writeAudit } from "../audit/audit"
import type { PendingEmail } from "../notifications/raise"
import { assertProjectActive } from "../projects/projects"
import { tools } from "../tools/registry"
import type { OnSiteInput } from "../fields/on-site-signature"
import { recordHooks } from "./hooks"
import {
  type ToolRecord,
  columns,
  tableRows,
  nextUpdatedAt,
  unsafeLockRecord,
  staleError,
} from "./record"
import {
  afterTurn,
  signerChecks,
  assertSignableNow,
  assertOwnDrawing,
  onSiteGiven,
} from "./sign-checks"

// Writes who signed and when into a signature field of a draft or submitted
// record (signerChecks, assertSignableNow). A tool signed in turn takes its
// signatures after submit, one after another (assertTurn). A signature given
// on site (`onSite`), such as D11.1's driver's, takes the name typed and the
// drawing uploaded, and keeps whose screen it was. With `updatedAt`, the
// record its signer was shown, a record changed since is refused with
// StaleRecordError, so nobody signs for what they have not seen.
export async function signField({
  ctx: { database, actor, transport },
  input: { recordId, fieldKey, given },
}: {
  ctx: ActionContext
  input: {
    recordId: string
    fieldKey: string
    given?: OnSiteInput & { updatedAt?: string }
  }
}): Promise<ToolRecord> {
  const checks = await signerChecks(database, actor, recordId, fieldKey)
  const { record, field, inTurn } = checks

  const onSite = onSiteGiven(given, field.onSite === true, { field: fieldKey })

  if (onSite) {
    await assertOwnDrawing(database, actor, record.projectId, onSite.drawing)
  }

  const outbox: PendingEmail[] = []

  const signed = await database.transaction(async (transaction) => {
    await assertProjectActive(transaction, record.projectId)

    const current = await unsafeLockRecord(transaction, recordId)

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

  await recordHooks().sendEmails?.(database, outbox, transport)

  return signed
}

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
