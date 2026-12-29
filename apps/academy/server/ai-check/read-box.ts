import type { ActionContext } from "@imhogen/engine/context"
import { currentRecordId } from "@imhogen/engine/records/screen"
import { getTool } from "@imhogen/engine/tools/registry"
import { eq } from "drizzle-orm"

import { projects, type AiSuggestion, type Role } from "@/db/schema"
import {
  secondRowKey,
  sentLine,
  type StoredScreenAiEntry,
  type WorkbookAiCheck,
} from "@/lib/ai-check"
import { screenAiCheckOf, type ResolvedScreenAiCheck } from "@/lib/ai-checks"
import { suggestionsOnRecord } from "@/server/ai/suggestions"

import { screenAiRights, type ScreenAiRights } from "./access"
import { readScreenForCheck } from "./read-screen"
import {
  saidNow,
  screenNow,
  withoutRepeats,
  type ScreenNow,
} from "./suggestion-now"
import { placeOf } from "./warnings"

type Database = ActionContext["database"]

// A note or a change of the AI is at the first cell it names. One the app found is on a whole table.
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

// What waits, in the shape the browser uses. Notes and changes say what they come to on the
// screen as it is now, and the browser works out the warnings itself.
function waiting(
  rows: readonly AiSuggestion[],
  { kinds }: ResolvedScreenAiCheck,
  now: ScreenNow | undefined
): StoredScreenAiEntry[] {
  return withoutRepeats(rows).flatMap((row): StoredScreenAiEntry[] => {
    const { id, kind, mode, reason, warningKey, advice, held, quote } = row

    // A draft of a chapter waits on a record too, and has no kind.
    if (kind === null || reason === null) {
      return []
    }

    if (warningKey !== null) {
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
    }

    const said = now && saidNow(row, now)

    if (!said) {
      return []
    }

    const { why, ...change } = said

    const shared = {
      id,
      title: kinds[kind]?.name ?? kind,
      place: placeOfNote(row),
      why,
      quote,
    }

    return mode === "change"
      ? [{ ...shared, entryKind: "change", ...change }]
      : [{ ...shared, entryKind: "note" }]
  })
}

// All that waits on a record, read at one moment, so no suggestion is compared with the
// answers of another.
const readWaiting = (
  database: Database,
  {
    projectId,
    recordId,
    actor,
  }: { projectId: string; recordId: string; actor: string },
  resolved: ResolvedScreenAiCheck
): Promise<StoredScreenAiEntry[]> =>
  database.transaction(
    async (transaction) => {
      const pending = (await suggestionsOnRecord(transaction, recordId)).filter(
        ({ state }) => state === "pending"
      )

      const [project] = pending.some(
        ({ kind, warningKey }) => kind !== null && warningKey === null
      )
        ? await transaction
            .select()
            .from(projects)
            .where(eq(projects.id, projectId))
        : []

      const now =
        project &&
        screenNow(
          resolved,
          await readScreenForCheck(transaction, {
            actor,
            project,
            rule: resolved.rule,
          })
        )

      return waiting(pending, resolved, now)
    },
    { isolationLevel: "repeatable read", accessMode: "read only" }
  )

export type ReadScreenAi = ScreenAiRights & {
  // What the dialog says is sent.
  sentText: string
  stored: StoredScreenAiEntry[]
}

// The box AI suggestions of a screen with rules, and who may do what there.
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

  const rights = await screenAiRights(database, {
    projectId,
    actor,
    roles,
    isPhaseOpen,
    isProjectActive,
    hasRules: resolved !== undefined,
  })

  if (!resolved || !rights.maySee) {
    return { ...rights, sentText: "", stored: [] }
  }

  const { rule } = resolved
  const recordId = await currentRecordId(database, projectId, toolId)

  return {
    ...rights,
    sentText:
      rule.warnings?.sentText ??
      sentLine(
        (rule.otherScreens ?? []).map(
          (other) => getTool(other.toolId)?.name ?? other.toolId
        )
      ),
    stored: recordId
      ? await readWaiting(database, { projectId, recordId, actor }, resolved)
      : [],
  }
}
