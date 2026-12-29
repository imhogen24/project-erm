import type { Database } from "@/db"
import type { ToolDefinition } from "@imhogen/engine/tools/define-tool"

import { approvedScreensRead } from "@/lib/live-values"
import { approvedWorkForLastPhase } from "@/server/thesis/last-phase-approved"
import { withApprovedWork } from "@/server/thesis/offered-work"

import type { PhaseAnswers } from "./changed-fields"
import { withOtherScreens } from "./other-screens"

// The approved versions in force a screen of a last phase picks rows from, never a draft
// of a phase that is open for a change or was skipped. Nothing for any other screen,
// whose lists read what is saved.
async function approvedAnswers(
  database: Pick<Database, "select">,
  projectId: string,
  { id, fields }: ToolDefinition
): Promise<PhaseAnswers | undefined> {
  const approved = approvedScreensRead(id)

  const picks = fields.some(
    (field) =>
      field.type === "table" &&
      field.columns.some(
        (column) =>
          column.type === "select" &&
          Array.isArray(column.optionsFrom) &&
          column.optionsFrom.some(({ tool }) => approved.includes(tool ?? ""))
      )
  )

  if (!picks) {
    return undefined
  }

  const { records } = await approvedWorkForLastPhase(
    database,
    { id: projectId },
    approved
  )

  return new Map(
    Object.entries(records).flatMap(([tool, answers]) =>
      answers ? [[tool, answers] as const] : []
    )
  )
}

// The screen as its page shows it, with everything its pick lists offer: the rows of
// other screens, as `withOtherScreens` reads them, and for a chapter of the thesis the
// approved work of the phases it is about, as it is now.
export const screenWithLists = async (
  database: Pick<Database, "select">,
  projectId: string,
  tool: ToolDefinition,
  kept?: PhaseAnswers
): Promise<ToolDefinition> =>
  withApprovedWork(
    database,
    projectId,
    await withOtherScreens(
      database,
      projectId,
      tool,
      kept ?? (await approvedAnswers(database, projectId, tool))
    )
  )
