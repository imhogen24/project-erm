import type { JsonObject } from "@imhogen/engine/db/schema"
import type { Reader } from "@imhogen/engine/permissions"
import { inheritedValues, readPayload } from "@imhogen/engine/records/inherited"
import { columns } from "@imhogen/engine/records/record"
import { and, eq, inArray, ne } from "drizzle-orm"

import type { LimitValues } from "@/db/project-lists"
import { toolRecords } from "@/db/schema"
import { NOTHING, titleOf } from "@/lib/concept-choice"
import { peakText } from "@/lib/equipment"
import {
  peakLineOf,
  screensRead,
  showsApprovedFigures,
  winnerLineOf,
  type Around,
} from "@/lib/live-values"
import type { LimitsNow } from "@/lib/project-limits"
import { limitsNow, withStarts } from "@/server/limits/read-limits"

import { approvedFigures } from "./approved-figures"
import { approvedLine } from "./approved-line"
import { approvedWinner } from "./approved-winner"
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
          .select(columns)
          .from(toolRecords)
          .where(
            and(
              eq(toolRecords.projectId, projectId),
              inArray(toolRecords.toolId, [...reads]),
              ne(toolRecords.state, "void")
            )
          )

  // With what a draft copies from an earlier phase, as it is there now.
  const answers: [string, JsonObject][] = []

  for (const record of records) {
    answers.push([record.toolId, await readPayload(database, record)])
  }

  // A screen that reads itself has copied values before anything is saved too.
  if (reads.includes(toolId) && !answers.some(([read]) => read === toolId)) {
    answers.push([
      toolId,
      await inheritedValues(database, { projectId, toolId, cycle: 1 }),
    ])
  }

  const winner =
    winnerLineOf(toolId) && (await approvedWinner(database, projectId))

  return {
    ...(winnerLineOf(toolId) && { winner: winner ? titleOf(winner) : NOTHING }),
    ...(peakLineOf(toolId) && {
      peak: peakText((await approvedLine(database, projectId))?.seasonal.peak),
    }),
    ...(showsApprovedFigures(toolId) && {
      approved: await approvedFigures(database, projectId),
    }),
    limits: limits ?? (await limitsNow(database, projectId)),
    records: Object.fromEntries(answers),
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
