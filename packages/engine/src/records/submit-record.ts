import type { ActionContext } from "../context"
import type { ToolRecord } from "./record"
import { unsafeTransitionRecord } from "./transition-record"

// Sends a complete draft to be approved, and records who submitted it. The
// people who may approve the tool are notified in the same transaction, and
// emailed once it commits.
export async function submitRecord({
  ctx: { database, actor, transport },
  input: { recordId },
}: {
  ctx: ActionContext
  input: { recordId: string }
}): Promise<ToolRecord> {
  return unsafeTransitionRecord({
    ctx: { database, actor, transport },
    input: { recordId, to: "submitted" },
  })
}
