import { cache } from "react"

import type { StandardsPlace } from "@/lib/own-standards"
import type { EnteredProject } from "@/lib/projects"
import type { EnteredWorkspace } from "@/lib/workspaces"
import { getDatabase } from "@/server/database"
import { nameWithStandards } from "@/server/standards/read-standards"
import { limitsOf } from "@/server/workspaces/check-limit"

const nameOf = cache((workspaceId: string) =>
  nameWithStandards(getDatabase(), workspaceId)
)

// The workspace whose own entries the panel shows on this page: that of the project, or
// the one that is open, when it has any. The page let the person in already.
export async function standardsPlaceOf(
  entered: EnteredWorkspace | undefined,
  project: EnteredProject | undefined
): Promise<StandardsPlace | undefined> {
  const workspaceId = project?.details.workspaceId ?? entered?.workspace.id
  const name = workspaceId && (await nameOf(workspaceId))

  return workspaceId && name
    ? { workspaceId, name, projectId: project?.project.id }
    : undefined
}

// Whether the menu of a workspace's pages has the link Standards library: while its plan
// includes it, and after that for as long as it has entries.
export const hasLibrary = (
  { workspace }: EnteredWorkspace,
  hasEntries: boolean
) => hasEntries || limitsOf(workspace).ownStandardsLibrary
