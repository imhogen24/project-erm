import type { Database, Transaction } from "../db"
import type { JsonObject } from "../db/schema"
import { EngineError } from "../errors/engine-error"
import type { Transport } from "../email/send"
import type { UnneededRows } from "../fields/unneeded-rows"
import type { PendingEmail } from "../notifications/raise"
import type { AppRole, AppServiceTrack } from "../register"

import type { ToolRecord } from "./record"
import type { FieldError } from "./validate"

type Reader = Pick<Database, "select">

// What records do for particular tools of the app, which the engine calls at
// fixed points without knowing what they do. Each app defines its own with
// `defineRecordHooks` once as it starts, with its definition: the ERM's are in
// apps/erm/server/records/hooks.ts. A hook left out does nothing.
export type RecordHooks = {
  // Why a sign-off due on a table row must wait beyond the row's own answers
  // and order, such as the ERM's D8.4 coat until QC clears the batch.
  // Undefined when the tool does not hold it.
  signOffHeld?: (
    toolId: string,
    payload: JsonObject,
    row: number
  ) => string | undefined
  // What a tool's own review rules ask of the approver beyond its fields,
  // such as the ERM's D7.6 inspection of each item received. None when left
  // out.
  reviewProblems?: (toolId: string, payload: JsonObject) => FieldError[]
  // The project's saved web request, which fields read with
  // `inherited.request`: the track its form was for, and one of its columns
  // as a line of text. Undefined when the project has none.
  webRequest?: (
    database: Reader,
    projectId: string
  ) => Promise<
    { track: AppServiceTrack; answer: (column: string) => string } | undefined
  >
  // Whether a person holding these roles on the project may read its web
  // request, such as the ERM's readers of D1.1. Nobody when left out.
  readsWebRequest?: (roles: readonly AppRole[]) => boolean
  // What a record the app starts holds at first, such as the ERM's D7.5
  // order from its category's D7.4 comparison. `writer` is the person it
  // starts for, when there is one. Nothing when left out.
  startOf?: (
    database: Reader,
    projectId: string,
    toolId: string,
    raisedFor: string,
    writer?: string
  ) => Promise<JsonObject>
  // Which fixed rows of a tool's tables this project does not need, such as Academy's tag
  // audits about phases that are not on the project's route. The first save, every later
  // save and submitting empty what was typed in them, and submitting asks for nothing
  // there. None when left out.
  unneededRows?: (
    database: Reader,
    record: Pick<ToolRecord, "projectId" | "toolId">
  ) => Promise<UnneededRows>
  // The answers submitting checks and keeps, when some rows follow another screen as it
  // is now, such as Academy's timed trials, one row per station. Those of the record
  // when left out.
  answersToSubmit?: (
    database: Reader,
    record: ToolRecord
  ) => Promise<JsonObject>
  // What submitting works out, such as the ERM's D3.7 variance: values the
  // submit rules read beside the answers, and what stops the submit.
  submittedValues?: (
    database: Reader,
    record: ToolRecord
  ) => Promise<{ values: JsonObject; errors: FieldError[] }>
  // What else stops a submit, such as the ERM's design tools keeping the rows
  // they started on.
  submitProblems?: (
    database: Reader,
    record: ToolRecord
  ) => Promise<FieldError[]>
  // Why a sign-off due on a table row is refused by what the project's other
  // records say, such as the ERM's D8.4 coat until a locked D8.5 clears its
  // batch. Undefined when nothing refuses it.
  signOffRefused?: (
    database: Reader,
    record: ToolRecord,
    row: number
  ) => Promise<string | undefined>
  // What the project's other records hold back from the approver's
  // signature, such as the ERM's D8.6 until every traveler is approved.
  signProblems?: (database: Reader, record: ToolRecord) => Promise<FieldError[]>
  // What the project's other records hold back from approving, such as the
  // ERM's D8.4 batch held by a D8.5 locked since it was submitted.
  approveProblems?: (
    database: Reader,
    record: ToolRecord
  ) => Promise<FieldError[]>
  // Figures filled in as a record locks, such as the ERM's overdue account
  // figures.
  valuesOnLock?: (
    database: Reader,
    record: ToolRecord,
    now: Date
  ) => Promise<JsonObject>
  // Who a locked record adds to the project, such as the ERM's D4.3 team,
  // before the tools it opens are announced. Returns the emails it raises.
  joinOnLock?: (
    transaction: Transaction,
    record: ToolRecord
  ) => Promise<PendingEmail[]>
  // What a record's lock does beyond the record, such as the ERM's NCRs,
  // rework orders, archive, project closure and handover. Returns the emails
  // it raises.
  onLock?: (
    transaction: Transaction,
    actor: string,
    record: ToolRecord,
    now: Date
  ) => Promise<PendingEmail[]>
  // Sends the emails the engine's notifications return, in the app's own
  // words. None are sent when left out.
  sendEmails?: (
    database: Database,
    emails: readonly PendingEmail[],
    transport?: Transport
  ) => Promise<void>
}

// Kept on the process's global object, like the app definition, so every
// bundle of the server reads the same hooks.
// SAFETY: only defineRecordHooks and recordHooks touch `imhogenRecordHooks`,
// and defineRecordHooks only writes RecordHooks.
const shared = globalThis as typeof globalThis & {
  imhogenRecordHooks?: RecordHooks
}

export function defineRecordHooks(hooks: RecordHooks): void {
  shared.imhogenRecordHooks = hooks
}

export function recordHooks(): RecordHooks {
  const hooks = shared.imhogenRecordHooks

  if (!hooks) {
    throw new EngineError(
      "INVALID_STATE",
      "No record hooks are defined: the app defines them as it starts"
    )
  }

  return hooks
}
