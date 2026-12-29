import type { Transaction } from "@imhogen/engine/audit"
import { EngineError } from "@imhogen/engine/errors"
import { isUuid } from "@imhogen/engine/fields/is-uuid"
import type { Reader } from "@imhogen/engine/permissions"
import { and, asc, eq } from "drizzle-orm"

import { aiRequests, aiSuggestions, type AiSuggestion } from "@/db/schema"

// The suggestions of every helper wait here until a person decides each one, once. AI only
// suggests: nothing but the person's own step changes their work.

// All there ever were for a set of minutes, the oldest request first.
export async function suggestionsFor(
  database: Reader,
  minutesId: string
): Promise<AiSuggestion[]> {
  const found = await database
    .select({ suggestion: aiSuggestions })
    .from(aiSuggestions)
    .innerJoin(aiRequests, eq(aiRequests.id, aiSuggestions.requestId))
    .where(eq(aiSuggestions.minutesId, minutesId))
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
  { id, minutesId }: { id: string; minutesId: string }
): Promise<AiSuggestion> {
  const [found] = isUuid(id)
    ? await transaction
        .select()
        .from(aiSuggestions)
        .where(
          and(eq(aiSuggestions.id, id), eq(aiSuggestions.minutesId, minutesId))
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

// All there ever were for a screen of a project, the oldest request first.
export async function screenSuggestionsFor(
  database: Reader,
  { projectId, toolId }: { projectId: string; toolId: string }
): Promise<AiSuggestion[]> {
  const found = await database
    .select({ suggestion: aiSuggestions })
    .from(aiSuggestions)
    .innerJoin(aiRequests, eq(aiRequests.id, aiSuggestions.requestId))
    .where(
      and(
        eq(aiSuggestions.projectId, projectId),
        eq(aiSuggestions.toolId, toolId)
      )
    )
    .orderBy(
      asc(aiRequests.askedAt),
      asc(aiRequests.id),
      asc(aiSuggestions.place)
    )

  return found.map(({ suggestion }) => suggestion)
}

// One pending screen entry, held until the transaction ends.
export async function holdPendingScreen(
  transaction: Transaction,
  { id, projectId, toolId }: { id: string; projectId: string; toolId: string }
): Promise<AiSuggestion> {
  const [found] = isUuid(id)
    ? await transaction
        .select()
        .from(aiSuggestions)
        .where(
          and(
            eq(aiSuggestions.id, id),
            eq(aiSuggestions.projectId, projectId),
            eq(aiSuggestions.toolId, toolId)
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
  | { state: "accepted"; row: string }
  | { state: "rejected" | "lapsed" }
  // With what a warning said then. A note says the same as before.
  | { state: "dismissed"; sentence?: string }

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
        decision.state === "dismissed" ? decision.sentence : null,
    })
    .where(eq(aiSuggestions.id, id))
}
