import { cache } from "react"

import { myContext } from "@/lib/projects"
import { readInbox } from "@/server/inbox/read-inbox"

// What waits for the signed-in person. Asked once per request: the number in the menu
// and the page Inbox are the same rows.
export const readMyInbox = cache(async () =>
  readInbox({ ctx: await myContext() })
)

// How many of them are of one project, for its row on Your projects.
export async function countWaiting(): Promise<(projectId: string) => number> {
  const byProject = Map.groupBy(
    await readMyInbox(),
    ({ project }) => project.id
  )

  return (projectId) => byProject.get(projectId)?.length ?? 0
}
