import type { JsonObject } from "../db/schema"
import { EngineError } from "../errors/engine-error"

// What records do for particular tools of the app, which the engine calls at
// fixed points without knowing what they do. Each app defines its own with
// `defineRecordHooks`, in a module its records modules load: the ERM's is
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

let current: RecordHooks | undefined

export function defineRecordHooks(hooks: RecordHooks): void {
  current = hooks
}

export function recordHooks(): RecordHooks {
  if (!current) {
    throw new EngineError(
      "INVALID_STATE",
      "No record hooks are defined: import the app's own records module before the engine's"
    )
  }

  return current
}
