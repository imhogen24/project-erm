import { writeAudit, type Transaction } from "@imhogen/engine/audit"
import { and, asc, eq, inArray } from "drizzle-orm"

import { aiSuggestions } from "@/db/schema"

import { decide, type Decision } from "./suggestions"

export type InRecords = {
  transaction: Transaction
  actor: string
  projectId: string
}

// Marks a suggestion on a screen's record, which the caller holds, with its line in the
// audit log of that record.
export async function markOnRecord(
  { transaction, actor, projectId }: InRecords,
  { id, recordId }: { id: string; recordId: string },
  decision: Decision,
  now: Date
): Promise<void> {
  await decide(transaction, { id, by: actor, now }, decision)
  await writeAudit(
    transaction,
    { recordId, projectId, actor, action: "updated", at: now },
    [
      {
        field: `suggestions.${id}`,
        oldValue: "pending",
        newValue:
          decision.state === "accepted"
            ? { state: decision.state, row: decision.row }
            : decision.state,
      },
    ]
  )
}

// What nobody decided on these records lapses, in the transaction that ends the work on
// them: a phase that is submitted, or an earlier version that is put back.
export async function lapseOnRecords(
  inside: InRecords,
  recordIds: readonly string[],
  now: Date
): Promise<void> {
  if (recordIds.length === 0) {
    return
  }

  const waiting = await inside.transaction
    .select({ id: aiSuggestions.id, recordId: aiSuggestions.recordId })
    .from(aiSuggestions)
    .where(
      and(
        inArray(aiSuggestions.recordId, [...recordIds]),
        eq(aiSuggestions.state, "pending")
      )
    )
    .orderBy(asc(aiSuggestions.id))
    .for("update")

  for (const { id, recordId } of waiting) {
    // Never null: it was found by its record.
    await markOnRecord(
      inside,
      { id, recordId: recordId! },
      { state: "lapsed" },
      now
    )
  }
}
