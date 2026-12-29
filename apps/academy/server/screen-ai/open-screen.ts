import { EngineError } from "@imhogen/engine/errors"
import { getRecordScreen } from "@imhogen/engine/records/screen"
import type { ToolDefinition } from "@imhogen/engine/tools/define-tool"
import { getTool } from "@imhogen/engine/tools/registry"

import { withLimitedRows } from "@/lib/limited-rows"
import { phaseOfRoute } from "@/lib/project-routes"
import { screenAiMessages } from "@/lib/screen-ai/types"
import { limitsOfPhase } from "@/server/limits/limits-of-phase"
import { aroundScreen } from "@/server/phases/around-screen"
import { holdOpenPhase } from "@/server/phases/hold-phase"
import { phaseStatesOf } from "@/server/phases/phase-states"
import { screenWithLists } from "@/server/phases/pick-lists"
import { shownOf } from "@/server/phases/shown-screen"
import { projectNotFound } from "@/server/projects/project-errors"
import type { InProject } from "@/server/projects/with-project"
import { offeredIn } from "@/server/thesis/offered-work"

// A screen of an open phase as it is saved, with what its results are worked out from, as
// the page shows it. The phase is held until the transaction ends.
export async function readOpenScreen(
  inside: InProject,
  toolId: string,
  toolOverride?: ToolDefinition
) {
  const { transaction, actor, project } = inside
  const defined = toolOverride ?? getTool(toolId)
  const phase = phaseOfRoute(project.serviceTrack, defined?.workbook ?? "")

  if (!defined || !phase) {
    throw projectNotFound()
  }

  await holdOpenPhase(inside, phase.workbook)

  const standing = (await phaseStatesOf(transaction, [project.id])).find(
    ({ workbook }) => workbook === phase.workbook
  )

  if (!standing || standing.state !== "open") {
    throw new EngineError("INVALID_STATE", screenAiMessages.notOpen)
  }

  const screen = await getRecordScreen(transaction, actor, project.id, toolId)
  const listed = await screenWithLists(transaction, project.id, defined)

  const around = await aroundScreen(transaction, {
    projectId: project.id,
    toolId,
    limits: await limitsOfPhase(transaction, standing),
  })

  const tool = withLimitedRows(listed, around.limits)

  return shownOf(transaction, project, phase, {
    tool,
    values: screen.record?.shown ?? {},
    around: { ...around, offered: offeredIn(tool) },
  })
}
