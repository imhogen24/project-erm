import type { JsonObject } from "../db/schema"
import { EngineError } from "../errors/engine-error"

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
