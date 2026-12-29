import type { ActionContext } from "@imhogen/engine/context"
import { currentRecordId } from "@imhogen/engine/records/screen"

import type { AiSuggestion } from "@/db/schema"
import { suggestionsOnRecord } from "@/server/ai/suggestions"
import { phaseOfTool } from "@/server/phases/read-phases"
import { openProject } from "@/server/projects/with-project"

import { readScreenAi, type ReadScreenAi } from "./read-box"

type Screen = { projectId: string; toolId: string }

// The box AI suggestions as the page of a screen reads it for this person.
export async function boxOf(
  { database, actor }: ActionContext,
  { projectId, toolId }: Screen
): Promise<ReadScreenAi> {
  const { project, roles } = await openProject({
    ctx: { database, actor },
    input: { projectId },
  })

  const phase = await phaseOfTool(database, projectId, toolId)

  return readScreenAi(database, {
    projectId,
    toolId,
    actor,
    roles,
    isPhaseOpen: phase?.state === "open",
    isProjectActive: project.status === "active",
  })
}

export async function rightsOn(ctx: ActionContext, screen: Screen) {
  const { maySee, mayDecide, mayAsk } = await boxOf(ctx, screen)

  return { maySee, mayDecide, mayAsk }
}

// What waits in that box, as it is stored.
export async function waitingOn(
  ctx: ActionContext,
  screen: Screen
): Promise<AiSuggestion[]> {
  const { stored } = await boxOf(ctx, screen)

  const recordId = await currentRecordId(
    ctx.database,
    screen.projectId,
    screen.toolId
  )

  const all = recordId ? await suggestionsOnRecord(ctx.database, recordId) : []

  return all.filter(({ id }) => stored.some((each) => each.id === id))
}
