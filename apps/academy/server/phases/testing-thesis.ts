import type { Database } from "@/db"
import { toolRecords, type ServiceTrack } from "@/db/schema"
import type { Workbook } from "@/db/workbook-list"
import { isChapter } from "@/lib/thesis"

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

  if (chapters.length > 0) {
    await database.insert(toolRecords).values(
      chapters.map(({ toolId }) => ({
        projectId: of.projectId,
        toolId,
        state: "submitted" as const,
        payload: { sections: [{ heading: "Summary", text: "It works." }] },
        submittedBy: by,
        submittedAt: at,
      }))
    )
  }
}
