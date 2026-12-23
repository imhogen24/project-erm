import type { TransactionContext } from "../context"
import { eq } from "drizzle-orm"

import { toolRecords, type JsonObject } from "../db/schema"
import { payloadChanges, writeAudit } from "../audit/audit"
import { assertProjectActive } from "../projects/projects"
import { tools } from "../tools/registry"
import { ValidationError } from "./validate"
import {
  type ToolRecord,
  columns,
  nextUpdatedAt,
  unsafeLockRecord,
} from "./record"
import { InvalidTransitionError } from "./record-errors"

// Writes system-filled values, such as D1.4's delivery status, inside the
// caller's transaction, with an audit line for each change. On a locked record
// (the default) the record stays locked: these fields are never typed, so
// locking does not freeze them. On a draft, such as D1.5 while the client
// chooses a time, a read-only table may be written too, and so may the
// fields named in `sentText`: text the person wrote that a send fills in, such
// as the date in D2.8's script once its invite goes. Any other field is
// refused. A null value removes the field.
export async function unsafeSetSystemValues({
  ctx: { transaction, actor },
  input: { recordId, systemValues, reason, state = "locked", sentText = [] },
}: {
  ctx: TransactionContext
  input: {
    recordId: string
    systemValues: Record<string, JsonObject[string] | null>
    reason: string
    state?: "locked" | "draft"
    sentText?: readonly string[]
  }
}): Promise<ToolRecord> {
  const current = await unsafeLockRecord(transaction, recordId)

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
