import type { JsonObject } from "@imhogen/engine/db/schema"
import type { Reader } from "@imhogen/engine/permissions"
import { and, eq, inArray, ne } from "drizzle-orm"

import { toolRecords } from "@/db/schema"
import { isApproved } from "@/lib/phase-state"
import { timedLine, type TimedLine } from "@/lib/timed-line"
import { CAPACITY_BASIS, TIME_STUDY } from "@/lib/tool-id"

import { phaseStatesOf } from "./phase-states"

// The stations of an existing line with their times and what they add up to, as the
// supervisor approved them, for the later phases of the route. Nothing while 03B is not
// approved, also while it is open for a change, or has no records. It checks nobody:
// whoever calls it has opened the project.
export async function approvedCapacity(
  database: Reader,
  projectId: string
): Promise<TimedLine | undefined> {
  const phase = (await phaseStatesOf(database, [projectId])).find(
    ({ workbook }) => workbook === "03B"
  )

  if (!phase || !isApproved(phase.state)) {
    return undefined
  }

  const records = await database
    .select({ toolId: toolRecords.toolId, payload: toolRecords.payload })
    .from(toolRecords)
    .where(
      and(
        eq(toolRecords.projectId, projectId),
        inArray(toolRecords.toolId, [CAPACITY_BASIS, TIME_STUDY]),
        ne(toolRecords.state, "void")
      )
    )

  const answers: Record<string, JsonObject> = Object.fromEntries(
    records.map(({ toolId, payload }) => [toolId, payload])
  )

  return answers[CAPACITY_BASIS] && answers[TIME_STUDY]
    ? timedLine(answers)
    : undefined
}
