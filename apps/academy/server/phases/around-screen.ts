import type { JsonObject } from "@imhogen/engine/db/schema"
import type { Reader } from "@imhogen/engine/permissions"
import { and, desc, eq, inArray, ne } from "drizzle-orm"

import type { LimitValues } from "@/db/project-lists"
import { phaseSubmissions, toolRecords } from "@/db/schema"
import type { Workbook } from "@/db/workbook-list"
import { screensRead, type Around } from "@/lib/live-values"
import { startingLimits, type LimitsNow } from "@/lib/project-limits"
import { limitsNow } from "@/server/limits/read-limits"

import type { PhaseAnswers } from "./changed-fields"

// The limits an approval kept. One added since had only the value it starts on.
const limitsOf = (kept: LimitValues): LimitsNow => ({
  ...startingLimits,
  ...kept,
})

// What the sums of a screen read beside its answers, as it is now. With `approvedAs`,
// the phase of the screen when it is approved, the limits are those kept with that
// approval, so a limit changed later changes nothing on it.
export async function aroundScreen(
  database: Reader,
  {
    projectId,
    toolId,
    approvedAs,
  }: { projectId: string; toolId: string; approvedAs?: Workbook }
): Promise<Around> {
  const [approval] = approvedAs
    ? await database
        .select({ limits: phaseSubmissions.limitValues })
        .from(phaseSubmissions)
        .where(
          and(
            eq(phaseSubmissions.projectId, projectId),
            eq(phaseSubmissions.workbook, approvedAs),
            eq(phaseSubmissions.decision, "approved")
          )
        )
        // The one in force, as in approvals.ts.
        .orderBy(
          desc(phaseSubmissions.decidedAt),
          desc(phaseSubmissions.submittedAt),
          desc(phaseSubmissions.id)
        )
        .limit(1)
    : []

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
    limits: approval
      ? limitsOf(approval.limits)
      : await limitsNow(database, projectId),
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
  limits: limitsOf(limits),
  records: Object.fromEntries(
    screensRead(toolId).map((read) => [read, kept.get(read)])
  ),
})
