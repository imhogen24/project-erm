import type { JsonObject } from "@imhogen/engine/db/schema"
import type { Reader } from "@imhogen/engine/permissions"
import { inheritedValues, readPayload } from "@imhogen/engine/records/inherited"
import { columns } from "@imhogen/engine/records/record"
import { getTool } from "@imhogen/engine/tools/registry"
import { and, eq, inArray, ne } from "drizzle-orm"

import type { LimitValues } from "@/db/project-lists"
import { projects, toolRecords } from "@/db/schema"
import { NOTHING, titleOf } from "@/lib/concept-choice"
import { customMachinesOf } from "@/lib/custom-machines"
import { peakText } from "@/lib/equipment"
import {
  approvedScreensRead,
  peakLineOf,
  readsApprovedWork,
  screensRead,
  showsApprovedFigures,
  showsCustomMachines,
  showsHandoffs,
  winnerLineOf,
  type Around,
} from "@/lib/live-values"
import type { LimitsNow } from "@/lib/project-limits"
import { DOE_PLAN } from "@/lib/tool-id"
import { limitsNow, withStarts } from "@/server/limits/read-limits"
import { handoffsNow } from "@/server/linked/handoffs-now"
import { resultsOfProject } from "@/server/linked/project-results"
import { hasTestPlan, testPlanFor } from "@/server/test-plan/plan-state"
import { approvedWorkForLastPhase } from "@/server/thesis/last-phase-approved"

import { approvedFigures } from "./approved-figures"
import { approvedLine } from "./approved-line"
import { approvedWinner } from "./approved-winner"
import type { PhaseAnswers } from "./changed-fields"
import { givenLists } from "./given-lists"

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

  const line = peakLineOf(toolId)
    ? await approvedLine(database, projectId)
    : undefined

  return {
    ...(winnerLineOf(toolId) && { winner: winner ? titleOf(winner) : NOTHING }),
    ...(peakLineOf(toolId) && { peak: peakText(line?.seasonal.peak) }),
    ...(line && {
      balance: { streams: line.streams, units: line.energy.units },
    }),
    ...(showsApprovedFigures(toolId) && {
      approved: await approvedFigures(database, projectId),
    }),
    ...(readsApprovedWork(toolId) && {
      approvedWork: await approvedWorkForLastPhase(
        database,
        { id: projectId },
        approvedScreensRead(toolId)
      ),
    }),
    ...(showsCustomMachines(toolId) && {
      customMachines: await customMachinesIn(database, projectId),
    }),
    ...(showsHandoffs(toolId) && {
      handoffs: await handoffsNow(database, projectId),
    }),
    limits: limits ?? (await limitsNow(database, projectId)),
    records: Object.fromEntries(answers),
    ...(await testPlanFor(
      database,
      { projectId, workbook: getTool(toolId)?.workbook },
      { [DOE_PLAN]: await planOf(database, projectId, toolId, answers) }
    )),
    ...(await givenLists(database, { projectId, toolIds: [toolId] })),
  }
}

// Read each time, as a machine can be started or closed at any moment.
async function customMachinesIn(database: Reader, projectId: string) {
  const [project] = await database
    .select({
      id: projects.id,
      name: projects.name,
      serviceTrack: projects.serviceTrack,
    })
    .from(projects)
    .where(eq(projects.id, projectId))

  return customMachinesOf(
    project ? await resultsOfProject(database, project) : []
  )
}

// The answers of the test plan, for a screen of its phase, which may not read them.
async function planOf(
  database: Reader,
  projectId: string,
  toolId: string,
  answers: readonly [string, JsonObject][]
): Promise<JsonObject | undefined> {
  if (!hasTestPlan(getTool(toolId)?.workbook)) {
    return undefined
  }

  const read = answers.find(([each]) => each === DOE_PLAN)

  if (read) {
    return read[1]
  }

  const [record] = await database
    .select({ payload: toolRecords.payload })
    .from(toolRecords)
    .where(
      and(
        eq(toolRecords.projectId, projectId),
        eq(toolRecords.toolId, DOE_PLAN),
        ne(toolRecords.state, "void")
      )
    )

  return record?.payload
}

// The same in an earlier version, only from what was kept of it. The caller adds where
// its test plan stood then (testPlanFor), and what is known of the rows it kept
// (givenLists).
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
