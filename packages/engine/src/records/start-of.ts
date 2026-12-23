import type { JsonObject } from "../db/schema"
import type { Transaction } from "../audit/audit"
import { recordHooks } from "./hooks"

// What a record the app starts holds at first (the app's `startOf` hook),
// such as the ERM's D7.5 order from its category's D7.4 comparison. `writer`
// is the person it starts for, when there is one. Nothing for most tools.
export async function startOf(
  database: Pick<Transaction, "select">,
  projectId: string,
  toolId: string,
  raisedFor: string,
  writer?: string
): Promise<JsonObject> {
  return (
    (await recordHooks().startOf?.(
      database,
      projectId,
      toolId,
      raisedFor,
      writer
    )) ?? {}
  )
}
