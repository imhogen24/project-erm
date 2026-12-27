import type { JsonObject } from "@imhogen/engine/db/schema"
import type { Reader } from "@imhogen/engine/permissions"
import { and, eq, inArray, ne } from "drizzle-orm"

import type { LimitValues } from "@/db/project-lists"
import { toolRecords } from "@/db/schema"
import { screensRead, type Around } from "@/lib/live-values"
import type { LimitsNow } from "@/lib/project-limits"
import { limitsNow, withStarts } from "@/server/limits/read-limits"

import type { PhaseAnswers } from "./changed-fields"

// What the sums of a screen read beside its answers, as it is now. `limits` are those
// its phase follows (limitsOfPhase). Left out, they are the project's now.
export async function aroundScreen(
  database: Reader,
  {
    projectId,
    toolId,
    limits,
  }: { projectId: string; toolId: string; limits?: LimitsNow }
): Promise<Around> {
  const reads = screensRead(toolId)

  const records =
    reads.length === 0
      ? []
      : await database
          .select({ toolId: toolRecords.toolId, payload: toolRecords.payload })
          .from(toolRecords)
          .where(
            and(
              eq(toolRecords.projectId, projectId),
              inArray(toolRecords.toolId, [...reads]),
              ne(toolRecords.state, "void")
            )
          )

  return {
    limits: limits ?? (await limitsNow(database, projectId)),
    records: Object.fromEntries(
      records.map((each): [string, JsonObject] => [each.toolId, each.payload])
    ),
  }
}

// The same in an earlier version, only from what was kept of it.
export const aroundThen = (
  toolId: string,
  limits: LimitValues,
  kept: PhaseAnswers
): Around => ({
  limits: withStarts(limits),
  records: Object.fromEntries(
    screensRead(toolId).map((read) => [read, kept.get(read)])
  ),
})
