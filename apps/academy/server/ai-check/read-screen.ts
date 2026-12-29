import type { Transaction } from "@imhogen/engine/audit"
import { getRecordScreen } from "@imhogen/engine/records/screen"
import { getTool } from "@imhogen/engine/tools/registry"

import type { ScreenAiCheck } from "@/lib/ai-check"
import { withLimitedRows } from "@/lib/limited-rows"
import type { Around } from "@/lib/live-values"
import { phaseOfRoute } from "@/lib/project-routes"
import { limitsOfPhase } from "@/server/limits/limits-of-phase"
import { aroundScreen } from "@/server/phases/around-screen"
import { phaseStatesOf, type PhaseStateRow } from "@/server/phases/phase-states"
import { screenWithLists } from "@/server/phases/pick-lists"
import { shownOf } from "@/server/phases/shown-screen"
import { projectNotFound } from "@/server/projects/project-errors"
import type { Project } from "@/server/projects/with-project"
import { offeredIn } from "@/server/thesis/offered-work"

import type { ScreenInput } from "./material"

export type ReadScreenResult = {
  recordId: string | undefined
  updatedAt: Date | undefined
  screen: ScreenInput
  // What the results of the screen are worked out from.
  around: Around
  otherScreens: Record<string, ScreenInput>
}

async function readOneIn(
  transaction: Transaction,
  {
    actor,
    project,
    toolId,
    standings,
  }: {
    actor: string
    project: Project
    toolId: string
    standings: readonly PhaseStateRow[]
  }
): Promise<
  | (Pick<ReadScreenResult, "recordId" | "updatedAt" | "around"> & {
      input: ScreenInput
    })
  | undefined
> {
  const defined = getTool(toolId)
  const phase = phaseOfRoute(project.serviceTrack, defined?.workbook ?? "")

  if (!defined || !phase) {
    return undefined
  }

  const standing = standings.find(({ workbook }) => workbook === phase.workbook)

  if (!standing) {
    return undefined
  }

  const screen = await getRecordScreen(transaction, actor, project.id, toolId)
  const listed = await screenWithLists(transaction, project.id, defined)

  const around = await aroundScreen(transaction, {
    projectId: project.id,
    toolId,
    limits: await limitsOfPhase(transaction, standing),
  })

  const tool = withLimitedRows(listed, around.limits)

  const shown = await shownOf(transaction, project, phase, {
    tool,
    values: screen.record?.shown ?? {},
    around: { ...around, offered: offeredIn(tool) },
  })

  return {
    recordId: screen.record?.id,
    updatedAt: screen.record?.updatedAt,
    input: { tool: shown.tool, values: shown.values },
    around: shown.around,
  }
}

// Reads a screen and every context screen its AI check rule names inside an open
// transaction, through the same shownOf pipeline as readShownScreen.
export async function readScreenForCheck(
  transaction: Transaction,
  {
    actor,
    project,
    rule,
  }: {
    actor: string
    project: Project
    rule: ScreenAiCheck
  }
): Promise<ReadScreenResult> {
  const standings = await phaseStatesOf(transaction, [project.id])

  const main = await readOneIn(transaction, {
    actor,
    project,
    toolId: rule.toolId,
    standings,
  })

  if (!main) {
    throw projectNotFound()
  }

  const otherScreens: Record<string, ScreenInput> = {}

  for (const ctxRule of rule.otherScreens ?? []) {
    const other = await readOneIn(transaction, {
      actor,
      project,
      toolId: ctxRule.toolId,
      standings,
    })

    if (other) {
      otherScreens[ctxRule.toolId] = other.input
    }
  }

  return {
    recordId: main.recordId,
    updatedAt: main.updatedAt,
    screen: main.input,
    around: main.around,
    otherScreens,
  }
}
