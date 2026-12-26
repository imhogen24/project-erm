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

  return back ? workspacePath(back.workspace.id) : PROJECTS_PATH
}
