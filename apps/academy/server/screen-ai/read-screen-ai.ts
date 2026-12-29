import type { Reader } from "@imhogen/engine/permissions"

import type { AiSuggestion, Role } from "@/db/schema"
import type { ScreenAiRules, StoredScreenAiEntry } from "@/lib/screen-ai/types"
import { suggestionsOnRecord } from "@/server/ai/suggestions"
import { chapterRecord } from "@/server/thesis/draft/chapter-record"
import { screenAiRulesFor } from "@/lib/ai-rules"

import { screenAiRights, type ScreenAiRights } from "./access"

// All warnings and notes there ever were on a screen, the oldest check first. A draft of a
// chapter waits on the same kind of record and is none of them.
export async function screenEntriesOf(
  database: Reader,
  { projectId, toolId }: { projectId: string; toolId: string }
): Promise<AiSuggestion[]> {
  const record = await chapterRecord(database, projectId, toolId)
  const found = record ? await suggestionsOnRecord(database, record.id) : []

  return found.filter(({ entryKind }) => entryKind !== "suggestion")
}

// Converts stored pending DB rows for a screen into the shape the browser uses.
export function storedEntriesFrom(
  rows: readonly AiSuggestion[],
  rules: ScreenAiRules
): StoredScreenAiEntry[] {
  const noteKindById = new Map(
    (rules.noteKinds ?? []).map((kind) => [kind.id, kind])
  )

  return rows.flatMap((row): StoredScreenAiEntry[] => {
    if (row.state !== "pending" || !row.placeData || !row.kind) {
      return []
    }

    if (row.entryKind === "warning" && row.warningKey && row.sentence) {
      return [
        {
          id: row.id,
          entryKind: "warning",
          kind: row.kind,
          warningKey: row.warningKey,
          place: row.placeData,
          sentence: row.sentence,
          advice: row.advice,
          held: row.held,
        },
      ]
    }

    if (row.entryKind === "note" && row.sentence) {
      const kindDef = noteKindById.get(row.kind)

      return [
        {
          id: row.id,
          entryKind: "note",
          kind: row.kind,
          title: kindDef?.name ?? row.kind,
          place: row.placeData,
          why: row.sentence,
          quote: row.quote,
          held: row.held,
        },
      ]
    }

    return []
  })
}

export type ReadScreenAi = ScreenAiRights & {
  // What the dialog says is sent.
  sentText: string
  stored: StoredScreenAiEntry[]
}

// Reads who may see/decide/ask and all waiting warnings/notes for a screen.
// Observers, unconfirmed supervisors and clients get maySee=false and stored=[].
export async function readScreenAi(
  database: Reader,
  {
    projectId,
    toolId,
    actor,
    roles,
    isPhaseOpen,
    isProjectActive,
    rulesOverride,
  }: {
    projectId: string
    toolId: string
    actor: string
    roles: readonly Role[]
    isPhaseOpen: boolean
    isProjectActive: boolean
    rulesOverride?: ScreenAiRules
  }
): Promise<ReadScreenAi> {
  const rules = rulesOverride ?? screenAiRulesFor(toolId)

  const rights = await screenAiRights(database, {
    projectId,
    actor,
    roles,
    isPhaseOpen,
    isProjectActive,
    hasRules: rules !== undefined,
  })

  if (!rules || !rights.maySee) {
    return { ...rights, sentText: "", stored: [] }
  }

  const rows = await screenEntriesOf(database, { projectId, toolId })

  return {
    ...rights,
    sentText: rules.sentText,
    stored: storedEntriesFrom(rows, rules),
  }
}
