import type { Database } from "../db"
import type { JsonObject } from "../db/schema"
import { EngineError } from "../errors/engine-error"
import type { AppRole, AppServiceTrack } from "../register"

import type { FieldError } from "./validate"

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
    database: Pick<Database, "select">,
    projectId: string
  ) => Promise<
    { track: AppServiceTrack; answer: (column: string) => string } | undefined
  >
  // Whether a person holding these roles on the project may read its web
  // request, such as the ERM's readers of D1.1. Nobody when left out.
  readsWebRequest?: (roles: readonly AppRole[]) => boolean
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
