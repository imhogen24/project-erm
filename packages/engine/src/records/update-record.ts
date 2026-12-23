import type { ActionContext } from "../context"
import type { JsonObject } from "../db/schema"
import { assertProjectActive } from "../projects/projects"
import { assertValid } from "./validate"
import {
  type ToolRecord,
  assertMay,
  unsafeLockRecord,
  unsafeLoadRecord,
} from "./record"
import { writeDraft } from "./write-draft"

export async function updateRecord({
  ctx: { database, actor },
  input: { recordId, payload },
}: {
  ctx: ActionContext
  input: { recordId: string; payload: JsonObject }
}): Promise<ToolRecord> {
  const record = await unsafeLoadRecord(database, recordId)

  await assertMay(database, actor, record.projectId, record.toolId, "write")

  // Only a draft can be edited, so required fields are not checked here.
  const checked = assertValid(record.toolId, payload, { forSubmit: false })

  return database.transaction(async (transaction) => {
    await assertProjectActive(transaction, record.projectId)

    return writeDraft(
      transaction,
      actor,
      await unsafeLockRecord(transaction, recordId),
      checked
    )
  })
}
