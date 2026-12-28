import type { ActionContext } from "@imhogen/engine/context"
import type { JsonObject } from "@imhogen/engine/db/schema"
import { inheritedValues } from "@imhogen/engine/records/inherited"
import { firstFree, liveOptionsOf } from "@imhogen/engine/records/options-from"
import { eq } from "drizzle-orm"

import { projectDetails } from "@/db/schema"
import { startingCycles } from "@/lib/cycle-plan"
import { startFromResult } from "@/lib/start-from-result"
import { originOf } from "@/server/linked/read-origin"
import { readCalendars } from "@/server/projects/read-calendar"
import {
  CYCLE_PLAN,
  DESIGN_BRIEF,
  SITE_UTILITY_BALANCE,
  TRIAL_LOG,
} from "@/lib/tool-id"
import { DEFAULT_POWER_FACTOR } from "@/lib/utility-balance"

type Screen = { projectId: string; toolId: string }

async function startOf(
  ctx: ActionContext,
  { projectId, toolId }: Screen
): Promise<JsonObject> {
  if (toolId === DESIGN_BRIEF) {
    const [form] = await ctx.database
      .select({ problemStatement: projectDetails.problemStatement })
      .from(projectDetails)
      .where(eq(projectDetails.projectId, projectId))

    return form ? { problemStatement: form.problemStatement } : {}
  }

  if (toolId === CYCLE_PLAN) {
    const { agreed } = await readCalendars({ ctx, input: { projectId } })

    return agreed ? { cycles: startingCycles(agreed) } : {}
  }

  if (toolId === SITE_UTILITY_BALANCE) {
    return { powerFactor: DEFAULT_POWER_FACTOR }
  }

  if (toolId === TRIAL_LOG) {
    return firstFree(
      await liveOptionsOf(ctx.database, projectId, TRIAL_LOG, null)
    )
  }

  return {}
}

// What the result a project was started from brings to a screen, if it was.
async function carriedStart(
  { database }: ActionContext,
  { projectId, toolId }: Screen
): Promise<JsonObject> {
  const origin = await originOf(database, projectId)

  return origin
    ? startFromResult(toolId, origin.carried, origin.source.requestId)
    : {}
}

// What a screen shows someone on the project before anything is saved on it. The
// first save keeps it with whatever was typed, and from then on it follows
// neither the project form, the calendar nor the result the project came from.
export async function startingValues(
  ctx: ActionContext,
  screen: Screen
): Promise<JsonObject> {
  return {
    ...(await carriedStart(ctx, screen)),
    ...(await startOf(ctx, screen)),
    // Read live from its screen, also before the first save.
    ...(await inheritedValues(ctx.database, { ...screen, cycle: 1 })),
  }
}
