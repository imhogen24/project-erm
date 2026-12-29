import type { Reader } from "@imhogen/engine/permissions"
import { currentRecordId } from "@imhogen/engine/records/screen"
import type { ToolDefinition } from "@imhogen/engine/tools/define-tool"
import { getTool } from "@imhogen/engine/tools/registry"

import type { AiSuggestion, Role } from "@/db/schema"
import {
  secondRowKey,
  type StoredScreenAiEntry,
  type WorkbookAiCheck,
} from "@/lib/ai-check"
import { screenAiCheckOf, type ResolvedScreenAiCheck } from "@/lib/ai-checks"
import { suggestionsOnRecord } from "@/server/ai/suggestions"

import { screenAiRights, type ScreenAiRights } from "./access"
import { columnKeyOf, notedItemsOf, proposalOf } from "./proposals"
import { placeOf } from "./warnings"

// A note of the AI is at the cell stored with it, or else at the first it names. One the
// app found is on a whole table.
function placeOfNote(row: AiSuggestion): StoredScreenAiEntry["place"] {
  const second = secondRowKey("")

  const cellKey =
    row.source === "ai"
      ? (row.cellKey ??
        Object.keys(row.held).find((key) => !key.startsWith(second)) ??
        null)
      : null

  return row.tableKey === ""
    ? { type: "table", field: cellKey ?? "" }
    : placeOf({ ...row, cellKey })
}

// What waits, in the shape the browser uses.
const waiting = (
  rows: readonly AiSuggestion[],
  { rule, kinds }: ResolvedScreenAiCheck,
  tool: ToolDefinition | undefined
): StoredScreenAiEntry[] =>
  rows.flatMap((row): StoredScreenAiEntry[] => {
    const { id, kind, reason, warningKey, advice, held, quote } = row

    if (row.state !== "pending" || kind === null || reason === null) {
      return []
    }

    const title = kinds[kind]?.name ?? kind

    if (row.mode !== "note") {
      return [
        {
          id,
          entryKind: "proposal",
          title,
          place: placeOf({ ...row, cellKey: columnKeyOf(row) }),
          why: reason,
          quote,
          proposal: proposalOf(tool, rule, row),
        },
      ]
    }

    return warningKey === null
      ? [
          {
            id,
            entryKind: "note",
            title,
            place: placeOfNote(row),
            why: reason,
            quote,
            ...(row.source === "ai" && {
              held,
              items: notedItemsOf(tool, row),
            }),
            ...(row.source === "app" &&
              rule.liveFindings && {
                finding: { kind, key: Object.keys(held)[0] ?? "" },
              }),
          },
        ]
      : [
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

// The box AI suggestions of a screen, and who may do what there.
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
  const sentText = resolved?.rule.sentText

  const rights = await screenAiRights(database, {
    projectId,
    actor,
    roles,
    isPhaseOpen,
    isProjectActive,
    hasRules: sentText !== undefined,
  })

  if (!resolved || sentText === undefined || !rights.maySee) {
    return { ...rights, sentText: "", stored: [] }
  }

  const recordId = await currentRecordId(database, projectId, toolId)

  return {
    ...rights,
    sentText,
    stored: recordId
      ? waiting(
          await suggestionsOnRecord(database, recordId),
          resolved,
          getTool(toolId)
        )
      : [],
  }
}
