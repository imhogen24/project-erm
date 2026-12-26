import { isDeepStrictEqual } from "node:util"

import type { Transaction } from "../db"
import {
  auditLog,
  type AuditAction,
  type ChangeRequestStatus,
  type JsonObject,
  type JsonValue,
} from "../db/schema"

export type { Transaction }

export type Change = {
  field: string
  oldValue: JsonValue | null
  newValue: JsonValue | null
}

// A line about the project itself has no record.
type Entry = {
  recordId: string | null
  projectId: string
  actor: string
  action: AuditAction
  reason?: string
  // When it happened. Left out, it is now.
  at?: Date
}

// A payload's own field, so a field named like an object's built-in, such as
// toString, is not read from Object's prototype. A missing field stays
// undefined, so it still differs from a field that holds null.
function fieldOf(payload: JsonObject, key: string): JsonValue | undefined {
  return Object.hasOwn(payload, key) ? payload[key] : undefined
}

// One change for each payload field whose value differs. A field that exists
// on only one side has nothing on the other.
export function payloadChanges(
  before: JsonObject,
  after: JsonObject
): Change[] {
  const keys = new Set([...Object.keys(before), ...Object.keys(after)])
  const changes: Change[] = []

  for (const key of keys) {
    const oldValue = fieldOf(before, key)
    const newValue = fieldOf(after, key)

    if (!isDeepStrictEqual(oldValue, newValue)) {
      changes.push({
        field: `payload.${key}`,
        oldValue: oldValue ?? null,
        newValue: newValue ?? null,
      })
    }
  }

  return changes
}

export function stateChange(oldState: string | null, newState: string): Change {
  return { field: "state", oldValue: oldState, newValue: newState }
}

// A change request moving from one status to the next, on the record it is
// about. The request's id is kept on both sides so its lines can be found.
export function changeRequestChange(
  id: string,
  oldStatus: ChangeRequestStatus | null,
  newStatus: ChangeRequestStatus,
  reason?: string
): Change {
  return {
    field: "change_request",
    oldValue: oldStatus === null ? null : { id, status: oldStatus },
    newValue:
      reason === undefined
        ? { id, status: newStatus }
        : { id, status: newStatus, reason },
  }
}

// Runs inside the caller's transaction, so the lines and the change they
// describe are saved together or not at all.
export async function writeAudit(
  transaction: Transaction,
  entry: Entry,
  changes: Change[]
): Promise<void> {
  if (changes.length === 0) {
    return
  }

  await transaction.insert(auditLog).values(
    changes.map((change) => ({
      recordId: entry.recordId,
      projectId: entry.projectId,
      actorId: entry.actor,
      action: entry.action,
      field: change.field,
      oldValue: change.oldValue,
      newValue: change.newValue,
      reason: entry.reason ?? null,
      createdAt: entry.at,
    }))
  )
}
