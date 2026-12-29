import type { ActionContext } from "@imhogen/engine/context"
import { currentRecordId } from "@imhogen/engine/records/screen"
import type { ToolDefinition } from "@imhogen/engine/tools/define-tool"
import { getTool } from "@imhogen/engine/tools/registry"
import { eq } from "drizzle-orm"

import { projects, type AiSuggestion, type Role } from "@/db/schema"
import {
  otherHeldKey,
  secondRowKey,
  type AppFinding,
  type StoredScreenAiEntry,
  type WorkbookAiCheck,
} from "@/lib/ai-check"
import { screenAiCheckOf, type ResolvedScreenAiCheck } from "@/lib/ai-checks"
import { suggestionsOnRecord } from "@/server/ai/suggestions"

import { screenAiRights, type ScreenAiRights } from "./access"
import { findingNow, findingsOn, isAppNote, withoutRepeats } from "./app-notes"
import { columnKeyOf, notedItemsOf, proposalOf } from "./proposals"
import { readScreenForCheck } from "./read-screen"
import { placeOf } from "./warnings"

type Database = ActionContext["database"]

// A field outside a table is a place of its own.
const placeIn = (
  row: AiSuggestion,
  cellKey: string | null
): StoredScreenAiEntry["place"] =>
  row.tableKey === ""
    ? { type: "table", field: cellKey ?? "" }
    : placeOf({ ...row, cellKey })

// A note of the AI is at the cell stored with it, or else at the first it names. One the
// app found is on a whole table.
function placeOfNote(row: AiSuggestion): StoredScreenAiEntry["place"] {
  const second = secondRowKey("")
  const other = otherHeldKey("")

  const cellKey =
    row.source === "ai"
      ? (row.cellKey ??
        Object.keys(row.held).find(
          (key) => !key.startsWith(second) && !key.startsWith(other)
        ) ??
        null)
      : null

  return placeIn(row, cellKey)
}

// What the app finds now, read only while a note of its own waits.
async function findingsNow(
  database: Database,
  rule: ResolvedScreenAiCheck["rule"],
  { projectId, actor }: { projectId: string; actor: string }
): Promise<readonly AppFinding[]> {
  const [project] = await database
    .select()
    .from(projects)
    .where(eq(projects.id, projectId))

  return project
    ? findingsOn(
        rule,
        await database.transaction((transaction) =>
          readScreenForCheck(transaction, { actor, project, rule })
        )
      )
    : []
}

// What waits, in the shape the browser uses.
const waiting = (
  rows: readonly AiSuggestion[],
  { rule, kinds }: ResolvedScreenAiCheck,
  tool: ToolDefinition | undefined,
  findings: readonly AppFinding[]
): StoredScreenAiEntry[] =>
  withoutRepeats(rows).flatMap((row): StoredScreenAiEntry[] => {
    const { id, kind, reason, warningKey, advice, held, quote } = row

    if (kind === null || reason === null) {
      return []
    }

    const finding = isAppNote(row) ? findingNow(row, findings) : undefined

    if (isAppNote(row) && !finding) {
      return []
    }

    const title = kinds[kind]?.name ?? kind

    if (row.mode !== "note") {
      return [
        {
          id,
          entryKind: "proposal",
          title,
          place: placeIn(row, columnKeyOf(row)),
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
            why: finding?.reason ?? reason,
            quote,
            ...(row.source === "ai" && {
              held,
              items: notedItemsOf(tool, row),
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
  database: Database,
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

  const pending = recordId
    ? (await suggestionsOnRecord(database, recordId)).filter(
        ({ state }) => state === "pending"
      )
    : []

  const findings = pending.some(isAppNote)
    ? await findingsNow(database, resolved.rule, { projectId, actor })
    : []

  return {
    ...rights,
    sentText,
    stored: waiting(pending, resolved, getTool(toolId), findings),
  }
}
