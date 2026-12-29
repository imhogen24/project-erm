import { writeAudit, type Transaction } from "@imhogen/engine/audit"
import { EngineError } from "@imhogen/engine/errors"
import { isUuid } from "@imhogen/engine/fields/is-uuid"
import type { Reader } from "@imhogen/engine/permissions"
import { and, asc, eq, inArray, type SQL } from "drizzle-orm"

import type { AiPurpose } from "@/db/ai-lists"
import { aiRequests, aiSuggestions, type AiSuggestion } from "@/db/schema"

// The suggestions of every helper wait here until a person decides each one, once. AI only
// suggests: nothing but the person's own step changes their work.

// All there ever were for a set of minutes, the oldest request first.
export const suggestionsFor = (
  database: Reader,
  minutesId: string
): Promise<AiSuggestion[]> =>
  suggestionsWhere(database, eq(aiSuggestions.minutesId, minutesId))

// The same for the record of a screen.
export const suggestionsOnRecord = (
  database: Reader,
  recordId: string
): Promise<AiSuggestion[]> =>
  suggestionsWhere(database, eq(aiSuggestions.recordId, recordId))

export type SuggestionWithRequest = {
  suggestion: AiSuggestion
  request: { id: string; purpose: AiPurpose; notRead: string[] | null }
}

// Every suggestion on a record with the request that made it, the oldest first.
export function suggestionsWithRequest(
  database: Reader,
  recordId: string
): Promise<SuggestionWithRequest[]> {
  return database
    .select({
      suggestion: aiSuggestions,
      request: {
        id: aiRequests.id,
        purpose: aiRequests.purpose,
        notRead: aiRequests.notRead,
      },
    })
    .from(aiSuggestions)
    .innerJoin(aiRequests, eq(aiRequests.id, aiSuggestions.requestId))
    .where(eq(aiSuggestions.recordId, recordId))
    .orderBy(
      asc(aiRequests.askedAt),
      asc(aiRequests.id),
      asc(aiSuggestions.place)
    )
}

async function suggestionsWhere(
  database: Reader,
  isFor: SQL
): Promise<AiSuggestion[]> {
  const found = await database
    .select({ suggestion: aiSuggestions })
    .from(aiSuggestions)
    .innerJoin(aiRequests, eq(aiRequests.id, aiSuggestions.requestId))
    .where(isFor)
    .orderBy(
      asc(aiRequests.askedAt),
      asc(aiRequests.id),
      asc(aiSuggestions.place)
    )

  return found.map(({ suggestion }) => suggestion)
}

async function holdPendingWhere(
  transaction: Transaction,
  id: string,
  belongs: SQL
): Promise<AiSuggestion> {
  const [found] = isUuid(id)
    ? await transaction
        .select()
        .from(aiSuggestions)
        .where(and(eq(aiSuggestions.id, id), belongs))
        .for("update")
    : []

  if (!found) {
    throw new EngineError("NOT_FOUND", "This suggestion is not there.")
  }

  if (found.state !== "pending") {
    throw new EngineError(
      "INVALID_STATE",
      "Someone already decided this suggestion."
    )
  }

  return found
}

// One that still waits on a set of minutes, held until the transaction ends.
export const holdPending = (
  transaction: Transaction,
  { id, minutesId }: { id: string; minutesId: string }
): Promise<AiSuggestion> =>
  holdPendingWhere(transaction, id, eq(aiSuggestions.minutesId, minutesId))

// One that still waits on the record of a screen, held until the transaction ends.
export const holdPendingOnRecord = (
  transaction: Transaction,
  { id, recordId }: { id: string; recordId: string }
): Promise<AiSuggestion> =>
  holdPendingWhere(transaction, id, eq(aiSuggestions.recordId, recordId))

export type Decision =
  { state: "accepted"; row: string } | { state: "rejected" | "lapsed" }

export async function decide(
  transaction: Transaction,
  { id, by, now }: { id: string; by: string; now: Date },
  decision: Decision
): Promise<void> {
  await transaction
    .update(aiSuggestions)
    .set({
      state: decision.state,
      decidedBy: by,
      decidedAt: now,
      acceptedRow: decision.state === "accepted" ? decision.row : null,
    })
    .where(eq(aiSuggestions.id, id))
}

// Marks every pending suggestion on these records as lapsed, with its line in the audit
// log under the person who submitted the phase.
export async function lapseRecordSuggestions(
  {
    transaction,
    projectId,
    actor,
  }: { transaction: Transaction; projectId: string; actor: string },
  recordIds: readonly string[],
  now: Date
): Promise<void> {
  if (recordIds.length === 0) {
    return
  }

  const waiting = await transaction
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
