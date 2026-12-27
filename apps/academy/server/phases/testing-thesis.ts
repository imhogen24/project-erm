import type { Database } from "@/db"
import { toolRecords, type ServiceTrack } from "@/db/schema"
import type { Workbook } from "@/db/workbook-list"
import { isChapter } from "@/lib/thesis"
import { offeredTo } from "@/server/thesis/offered-work"

import { neededScreensOf } from "./phase-work"

// Every chapter a project's thesis needs, complete and submitted, for a last phase that
// a test puts in review by hand. Nothing for any other phase.
export async function submitThesis(
  database: Database,
  {
    by,
    at,
    ...of
  }: {
    projectId: string
    track: ServiceTrack
    workbook: Workbook
    by: string
    at: Date
  }
): Promise<void> {
  const chapters = (await neededScreensOf(database, of)).filter(({ toolId }) =>
    isChapter(toolId)
  )

  for (const { toolId } of chapters) {
    const offered = await offeredTo(database, of.projectId, toolId)

    await database.insert(toolRecords).values({
      projectId: of.projectId,
      toolId,
      state: "submitted",
      payload: {
        sections: [
          {
            heading: "Summary",
            text: "It works.",
            // One that is about approved work picks some.
            ...(offered?.needsPart && { approved: offered.parts[0] }),
          },
        ],
      },
      submittedBy: by,
      submittedAt: at,
    })
  }
}
