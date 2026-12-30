import { writeAudit, type Transaction } from "@imhogen/engine/audit"
import { and, asc, eq, inArray } from "drizzle-orm"

import { aiRequests, aiSuggestions, toolRecords } from "@/db/schema"
import { decide } from "@/server/ai/suggestions"

// Ends pending AI suggestions on these screens (screen checks and chapter drafts) when
// their phase is submitted or put back.
export async function lapseScreenChecks(
  {
    transaction,
    actor,
    projectId,
  }: { transaction: Transaction; actor: string; projectId: string },
  { toolIds, now }: { toolIds: readonly string[]; now: Date }
): Promise<void> {
  if (toolIds.length === 0) {
    return
  }

  const pending = await transaction
    .select({ id: aiSuggestions.id, recordId: toolRecords.id })
    .from(aiSuggestions)
    .innerJoin(aiRequests, eq(aiRequests.id, aiSuggestions.requestId))
    .innerJoin(toolRecords, eq(toolRecords.id, aiSuggestions.recordId))
    .where(
      and(
        inArray(aiRequests.purpose, ["screen_check", "chapter_draft"]),
        eq(toolRecords.projectId, projectId),
        inArray(toolRecords.toolId, [...toolIds]),
        eq(aiSuggestions.state, "pending")
      )
    )
    .orderBy(asc(aiSuggestions.id))
    .for("update")

  for (const { id, recordId } of pending) {
    await decide(transaction, { id, by: actor, now }, { state: "lapsed" })
    await writeAudit(
      transaction,
      { recordId, projectId, actor, action: "updated", at: now },
      [
        {
          field: `suggestions.${id}`,
          oldValue: "pending",
          newValue: "lapsed",
        },
      ]
    )
  }
}
