import type { Reader } from "@imhogen/engine/permissions"
import { currentRecordId } from "@imhogen/engine/records/screen"

import type { AiSuggestion, Role } from "@/db/schema"
import {
  secondRowKey,
  type StoredScreenAiEntry,
  type WorkbookAiCheck,
} from "@/lib/ai-check"
import { screenAiCheckOf, type ResolvedScreenAiCheck } from "@/lib/ai-checks"
import { suggestionsOnRecord } from "@/server/ai/suggestions"

import { screenAiRights, type ScreenAiRights } from "./access"
import { placeOf } from "./warnings"

// A note of the AI is at the first cell it names. One the app found is on a whole table.
function placeOfNote(row: AiSuggestion): StoredScreenAiEntry["place"] {
  const second = secondRowKey("")

  const cellKey =
    row.source === "ai"
      ? (Object.keys(row.held).find((key) => !key.startsWith(second)) ?? null)
      : null

  return row.tableKey === ""
    ? { type: "table", field: cellKey ?? "" }
    : placeOf({ ...row, cellKey })
}

// What waits, in the shape the browser uses. A change has no place in the box yet: it needs
// Accept, which no screen has.
const waiting = (
  rows: readonly AiSuggestion[],
  { kinds }: ResolvedScreenAiCheck
): StoredScreenAiEntry[] =>
  rows.flatMap((row): StoredScreenAiEntry[] => {
    const { id, kind, reason, warningKey, advice, held, quote } = row

    if (
      row.state !== "pending" ||
      row.mode !== "note" ||
      kind === null ||
      reason === null
    ) {
      return []
    }

    if (warningKey === null) {
      const note: Extract<StoredScreenAiEntry, { entryKind: "note" }> = {
        id,
        entryKind: "note",
        title: kinds[kind]?.name ?? kind,
        place: placeOfNote(row),
        why: reason,
        quote,
      }

      if (row.source === "ai") {
        note.held = held
      }

      return [note]
    }

    return [
      {
        id,
        entryKind: "warning",
        kind,
        warningKey,
        place: placeOf(row),
        sentence: reason,
        advice,
        held,
      },
    ]
  })

export type ReadScreenAi = ScreenAiRights & {
  // What the dialog says is sent.
  sentText: string
  stored: StoredScreenAiEntry[]
}

// The box AI suggestions of a screen with warnings, and who may do what there.
export async function readScreenAi(
  database: Reader,
  {
    projectId,
    toolId,
    actor,
    roles,
    isPhaseOpen,
    isProjectActive,
    checks,
  }: {
    projectId: string
    toolId: string
    actor: string
    roles: readonly Role[]
    isPhaseOpen: boolean
    isProjectActive: boolean
    // Made-up rules, in tests.
    checks?: readonly WorkbookAiCheck[]
  }
): Promise<ReadScreenAi> {
  const resolved = screenAiCheckOf(toolId, checks)
  const warnings = resolved?.rule.warnings

  const rights = await screenAiRights(database, {
    projectId,
    actor,
    roles,
    isPhaseOpen,
    isProjectActive,
    hasRules: warnings !== undefined,
  })

  if (!resolved || !warnings || !rights.maySee) {
    return { ...rights, sentText: "", stored: [] }
  }

  const recordId = await currentRecordId(database, projectId, toolId)

  return {
    ...rights,
    sentText: warnings.sentText,
    stored: recordId
      ? waiting(await suggestionsOnRecord(database, recordId), resolved)
      : [],
  }
}
