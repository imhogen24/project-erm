import { PROJECTS_PATH } from "@/lib/project-paths"
import { workspacePath } from "@/lib/workspace-path"

// Where Your projects leads from inside a project: its workspace for a member
// of it, otherwise the person's first one, otherwise the list of every project
// they are on. `workspaces` are theirs, in the order they joined.
export function backPathOf(
  workspaces: readonly { workspace: { id: string } }[],
  projectWorkspaceId: string
): string {
  const back =
    workspaces.find(({ workspace }) => workspace.id === projectWorkspaceId) ??
    workspaces[0]

  return homePathOf(back?.workspace.id)
}

// Where Your projects leads outside a project: the workspace that is open or the first
// one, or, without any, the page of someone in none.
export const homePathOf = (workspaceId: string | undefined): string =>
  workspaceId === undefined ? PROJECTS_PATH : workspacePath(workspaceId)
