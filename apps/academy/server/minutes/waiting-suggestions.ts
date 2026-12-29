import type { Reader } from "@imhogen/engine/permissions"

import { formOf } from "@/lib/minutes/forms"
import type { ShownSuggestion } from "@/lib/minutes/suggestions"
import { suggestionsFor } from "@/server/ai/suggestions"

import { namesOf } from "./minutes-people"
import { linkNamesOf, type StoredMinutes } from "./minutes-values"
import { shownSuggestion, type givenCells } from "./suggestion-rows"

// The suggestions that wait for a draft, for whoever may read it.
export async function waitingFor(
  database: Reader,
  stored: StoredMinutes,
  now: Parameters<typeof givenCells>[1]
): Promise<ShownSuggestion[]> {
  const { minutes } = stored
  const all = await suggestionsFor(database, minutes.id)
  const waiting = all.filter(({ state }) => state === "pending")

  if (waiting.length === 0) {
    return []
  }

  const names = await namesOf(
    database,
    waiting
      .flatMap(({ cells, held }) => [
        cells.assignee,
        cells.owner,
        held.assignee,
        held.owner,
      ])
      .filter((id) => id !== undefined && id !== "")
  )

  return waiting.map((suggestion) =>
    shownSuggestion(formOf(minutes.form), suggestion, {
      ...now,
      names,
      linkNames: linkNamesOf(stored),
    })
  )
}
