import type { Reader } from "@imhogen/engine/permissions"
import { getTool } from "@imhogen/engine/tools/registry"
import { and, eq, ne } from "drizzle-orm"

import { toolRecords } from "@/db/schema"
import type { Workbook } from "@/db/workbook-list"
import type { LayoutWork } from "@/lib/finished-machine"
import { withFollowedRows } from "@/lib/followed-rows"
import { SPACE_SLP } from "@/lib/tool-id"
import { givenLists } from "@/server/phases/given-lists"
import { openChangesOf } from "@/server/phases/read-changes"
import { phasesOf } from "@/server/phases/read-phases"

// The phase that places the machines of a line.
export const LAYOUT: Workbook = "03F"

// Where the layout of a process project stands, with P6.1 as it is now. It checks
// nobody's rights: the caller does.
export async function layoutWorkOf(
  database: Reader,
  projectId: string
): Promise<LayoutWork> {
  const phase = (await phasesOf(database, projectId)).find(
    ({ workbook }) => workbook === LAYOUT
  )

  if (!phase) {
    return { isChangeAsked: false }
  }

  const [record] = await database
    .select({ payload: toolRecords.payload })
    .from(toolRecords)
    .where(
      and(
        eq(toolRecords.projectId, projectId),
        eq(toolRecords.toolId, SPACE_SLP),
        ne(toolRecords.state, "void")
      )
    )

  const { given } = await givenLists(database, {
    projectId,
    toolIds: [SPACE_SLP],
  })

  const tool = getTool(SPACE_SLP)
  const saved = record?.payload ?? {}

  return {
    phase: { state: phase.state, version: phase.version },
    payload: tool ? withFollowedRows(tool, saved, {}, undefined, given) : saved,
    given,
    isChangeAsked: (await openChangesOf(database, [projectId])).some(
      ({ workbook, status }) => workbook === LAYOUT && status === "requested"
    ),
  }
}
