import { isAppWorkbook } from "@imhogen/engine/app-definition"
import { isUuid } from "@imhogen/engine/fields/is-uuid"
import type { Reader } from "@imhogen/engine/permissions"
import { getTool } from "@imhogen/engine/tools/registry"
import { and, asc, eq } from "drizzle-orm"

import { projectPhases, toolRecords, type ProjectPhase } from "@/db/schema"
import type { Workbook } from "@/db/workbook-list"

// The phases of the project that have opened, the oldest first.
export function phasesOf(
  database: Reader,
  projectId: string
): Promise<ProjectPhase[]> {
  return database
    .select()
    .from(projectPhases)
    .where(eq(projectPhases.projectId, projectId))
    .orderBy(asc(projectPhases.openedAt), asc(projectPhases.workbook))
}

// The phase a screen belongs to, or undefined while it is not open yet. With
// `hold`, nobody submits, approves or takes the phase away until the caller's
// transaction ends; others may hold it too.
export async function phaseOfTool(
  database: Reader,
  projectId: string,
  toolId: string,
  { hold = false }: { hold?: boolean } = {}
): Promise<ProjectPhase | undefined> {
  const workbook = getTool(toolId)?.workbook

  if (!isAppWorkbook(workbook)) {
    return undefined
  }

  const query = database
    .select()
    .from(projectPhases)
    .where(
      and(
        eq(projectPhases.projectId, projectId),
        eq(projectPhases.workbook, workbook)
      )
    )

  const [phase] = await (hold ? query.for("share") : query)

  return phase
}

// The workbooks whose phase is open, so whose screens may be started. `hold` as
// for phaseOfTool.
export async function openWorkbooks(
  database: Reader,
  projectId: string,
  { hold }: { hold: boolean }
): Promise<Workbook[]> {
  const query = database
    .select({ workbook: projectPhases.workbook })
    .from(projectPhases)
    .where(
      and(
        eq(projectPhases.projectId, projectId),
        eq(projectPhases.state, "open")
      )
    )

  const open = await (hold ? query.for("share") : query)

  return open.map(({ workbook }) => workbook)
}

// Whether a record can be reached: its phase has opened. A draft of a route the
// team left stays in the database, but nobody opens it or its files.
export async function isReachable(
  database: Reader,
  recordId: string
): Promise<boolean> {
  if (!isUuid(recordId)) {
    return false
  }

  const [record] = await database
    .select({ projectId: toolRecords.projectId, toolId: toolRecords.toolId })
    .from(toolRecords)
    .where(eq(toolRecords.id, recordId))

  return (
    record !== undefined &&
    (await phaseOfTool(database, record.projectId, record.toolId)) !== undefined
  )
}
