import type { ActionContext } from "../context"
import {
  type ToolRecord,
  assertMay,
  unsafeLoadRecord,
  asShownTo,
} from "./record"

export async function getRecord({
  ctx: { database, actor },
  input: { recordId },
}: {
  ctx: ActionContext
  input: { recordId: string }
}): Promise<ToolRecord> {
  const record = await unsafeLoadRecord(database, recordId)

  await assertMay(database, actor, record.projectId, record.toolId, "read")

  return await asShownTo(database, actor, record)
}
