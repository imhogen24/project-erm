import type { Transaction } from "@imhogen/engine/audit"
import { EngineError } from "@imhogen/engine/errors"
import { isUuid } from "@imhogen/engine/fields/is-uuid"
import type { Reader } from "@imhogen/engine/permissions"
import { and, asc, eq, inArray, isNotNull, type SQL } from "drizzle-orm"

import {
  aiRequests,
  aiSuggestions,
  toolRecords,
  type AiSuggestion,
} from "@/db/schema"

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
  { id, ...on }: { id: string } & ({ minutesId: string } | { recordId: string })
): Promise<AiSuggestion> {
  const [found] = isUuid(id)
    ? await transaction
        .select()
        .from(aiSuggestions)
        .where(
          and(
            eq(aiSuggestions.id, id),
            "minutesId" in on
              ? eq(aiSuggestions.minutesId, on.minutesId)
              : eq(aiSuggestions.recordId, on.recordId)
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

// Those of the checks of these screens that still wait, with the screen each is on. The
// drafts of a chapter are no checks and are left as they are.
export const waitingChecksOn = (
  database: Reader,
  { projectId, toolIds }: { projectId: string; toolIds: string[] }
): Promise<{ id: string; toolId: string }[]> =>
  database
    .select({ id: aiSuggestions.id, toolId: toolRecords.toolId })
    .from(aiSuggestions)
    .innerJoin(toolRecords, eq(toolRecords.id, aiSuggestions.recordId))
    .where(
      and(
        eq(toolRecords.projectId, projectId),
        inArray(toolRecords.toolId, toolIds),
        isNotNull(aiSuggestions.kind),
        eq(aiSuggestions.state, "pending")
      )
    )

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
