import type { ActionContext } from "../context"
import { assertProjectActive } from "../projects/projects"
import { type ToolRecord, unsafeLockRecord } from "./record"
import { signerChecks, assertSignableNow } from "./sign-checks"

// Whether the person may sign the field now, with the same checks as
// signing, such as D11.1's driver: the pad opens only for a record that
// can take the signature. Changes nothing.
export async function checkSignature({
  ctx: { database, actor },
  input: { recordId, fieldKey },
}: {
  ctx: ActionContext
  input: { recordId: string; fieldKey: string }
}): Promise<ToolRecord> {
  const checks = await signerChecks(database, actor, recordId, fieldKey)

  return database.transaction(async (transaction) => {
    await assertProjectActive(transaction, checks.record.projectId)

    const current = await unsafeLockRecord(transaction, recordId)

    await assertSignableNow(transaction, current, {
      ...checks,
      fieldKey,
      actor,
    })

    return current
  })
}
