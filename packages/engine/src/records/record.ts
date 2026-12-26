import { eq } from "drizzle-orm"
import { z } from "zod"

import { getApp, isClientRole } from "../app/app-definition"
import type { Database } from "../db"
import { toolRecords, type JsonObject, type RecordState } from "../db/schema"
import type { Transaction } from "../audit/audit"
import {
  PermissionDeniedError,
  assertCan,
  rolesOn,
  type Action,
} from "../permissions/permissions"
import { systemActor } from "../system/system"
import { tools } from "../tools/registry"
import { readPayload, withoutHiddenAnswers } from "./inherited"
import {
  hasInternalFields,
  readsAsClient,
  withoutInternalValues,
} from "./shown-fields"
import { RecordNotFoundError, StaleRecordError } from "./record-errors"

// Whether the app makes the tool only read on the project for now, such as
// the ERM's later workbooks while its work is halted.
export async function readOnlyNow(
  database: Pick<Database, "select">,
  projectId: string,
  toolId: string
): Promise<boolean> {
  return (await getApp().readOnlyNow?.(database, projectId, toolId)) === true
}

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

export const columns = {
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
export function nextUpdatedAt(record: ToolRecord): Date {
  return new Date(Math.max(Date.now(), record.updatedAt.getTime() + 1))
}

// The system holds no roles, so it skips the permission check to read and
// write, but it can never approve or lock. Every check after this one still
// applies to it.
export async function assertMay(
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

// Reads the record and holds its row until the transaction ends, so a second
// call waits and then sees what the first one did.
export async function unsafeLockRecord(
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

  return held.length > 0 && held.every(isClientRole)
}

export async function asShownTo(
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

// An older copy of the record's answers, as this person may see them. Its inherited
// values stay as they were copied in then. The caller has checked that the person
// may read the record.
export async function copyShownTo(
  database: Pick<Database, "select">,
  actor: string,
  record: ToolRecord,
  payload: JsonObject
): Promise<JsonObject> {
  if (await hiddenFromClient(database, actor, record)) {
    return {}
  }

  const shown = await asShownTo(database, actor, {
    ...record,
    state: "locked",
    payload,
  })

  return shown.payload
}

// Loads the record without a permission check, for the operations below that
// need its project and tool before they can check.
export async function unsafeLoadRecord(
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

// The newer record goes back as the screen would show it.
export async function staleError(
  database: Pick<Database, "select">,
  actor: string,
  record: ToolRecord
): Promise<StaleRecordError> {
  return new StaleRecordError(await asShownTo(database, actor, record))
}

export const tableRows = z.array(z.record(z.string(), z.unknown())).catch([])
