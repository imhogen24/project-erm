import type { ActionContext } from "@imhogen/engine/context"
import { and, desc, eq, inArray, ne } from "drizzle-orm"

import { toolRecords } from "@/db/schema"
import type { CommandExtras } from "@/lib/command-rows"
import { phaseTreeOf } from "@/lib/phase-tree"
import { listMinutes } from "@/server/minutes/read-minutes"
import { openProject } from "@/server/projects/with-project"

// What the command menu asks as it opens inside a project: the minutes the person may
// read, and the record of each screen the menu shows as open. A draft left in a phase
// that has not opened, a void record and a chapter the thesis leaves out have none.
export async function readCommandExtras({
  ctx,
  input: { projectId },
}: {
  ctx: ActionContext
  input: { projectId: string }
}): Promise<CommandExtras> {
  const opened = await openProject({ ctx, input: { projectId } })

  const [{ workbooks }, { minutes }] = await Promise.all([
    phaseTreeOf(ctx, opened),
    listMinutes({ ctx, input: { projectId } }),
  ])

  const open = workbooks.flatMap(({ tools }) =>
    tools.filter((tool) => tool.open).map(({ toolId }) => toolId)
  )

  const records =
    open.length === 0
      ? []
      : await ctx.database
          .selectDistinctOn([toolRecords.toolId], {
            toolId: toolRecords.toolId,
            recordId: toolRecords.id,
          })
          .from(toolRecords)
          .where(
            and(
              eq(toolRecords.projectId, projectId),
              inArray(toolRecords.toolId, open),
              ne(toolRecords.state, "void")
            )
          )
          .orderBy(toolRecords.toolId, desc(toolRecords.cycle))

  return {
    minutes: minutes.map(({ id, title, state, date }) => ({
      id,
      title,
      state,
      date,
    })),
    records,
  }
}
