import type { Transaction } from "@imhogen/engine/audit"
import { EngineError } from "@imhogen/engine/errors"
import { isUuid } from "@imhogen/engine/fields/is-uuid"
import type { Reader } from "@imhogen/engine/permissions"
import { and, asc, eq, type SQL } from "drizzle-orm"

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

// One that still waits, held until the transaction ends.
export async function holdPending(
  transaction: Transaction,
  {
    id,
    ...isFor
  }: { id: string } & ({ minutesId: string } | { recordId: string })
): Promise<AiSuggestion> {
  const [found] = isUuid(id)
    ? await transaction
        .select()
        .from(aiSuggestions)
        .where(
          and(
            eq(aiSuggestions.id, id),
            "recordId" in isFor
              ? eq(aiSuggestions.recordId, isFor.recordId)
              : eq(aiSuggestions.minutesId, isFor.minutesId)
          )
        )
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

export type Decision =
  // No row for a field of a screen outside its tables.
  | { state: "accepted"; row: string | null }
  // With what a warning said as it was dismissed.
  | { state: "rejected"; sentence?: string }
  | { state: "lapsed" }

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
      dismissedSentence:
        decision.state === "rejected" ? decision.sentence : null,
    })
    .where(eq(aiSuggestions.id, id))
}
