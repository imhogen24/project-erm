import type { ActionContext } from "@imhogen/engine/context"
import type { JsonObject } from "@imhogen/engine/db/schema"
import { inheritedValues } from "@imhogen/engine/records/inherited"
import { eq } from "drizzle-orm"

import { projectDetails } from "@/db/schema"
import { startingCycles } from "@/lib/cycle-plan"
import { readCalendars } from "@/server/projects/read-calendar"
import { CYCLE_PLAN, DESIGN_BRIEF } from "@/lib/tool-id"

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

  return {}
}

// What a screen shows someone on the project before anything is saved on it. The
// first save keeps it with whatever was typed, and from then on it follows
// neither the project form nor the calendar.
export async function startingValues(
  ctx: ActionContext,
  screen: Screen
): Promise<JsonObject> {
  return {
    ...(await startOf(ctx, screen)),
    // Read live from its screen, also before the first save.
    ...(await inheritedValues(ctx.database, { ...screen, cycle: 1 })),
  }
}
