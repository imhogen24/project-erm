import { planPath } from "@/lib/plan-page"
import type { EnteredProject } from "@/lib/projects"
import { requireSession } from "@/lib/session"
import { listMyWorkspaces, type EnteredWorkspace } from "@/lib/workspaces"
import { getDatabase } from "@/server/database"
import { mayUpgrade } from "@/server/plans/may-upgrade"

// Where Upgrade in the menu leads, for whoever has it: the page Plan of the open workspace,
// or of the open project's. On a page of neither it is that of their only workspace, as
// with several nobody could tell which one is meant.
export async function upgradePathOf(
  entered: EnteredWorkspace | undefined,
  project: EnteredProject | undefined
): Promise<string | undefined> {
  const [session, mine] = await Promise.all([
    requireSession(),
    listMyWorkspaces(),
  ])

  const open = entered?.workspace.id ?? project?.details.workspaceId

  const found =
    entered || project
      ? mine.find(({ workspace }) => workspace.id === open)
      : mine.length === 1
        ? mine[0]
        : undefined

  return found &&
    (await mayUpgrade({
      ctx: { database: getDatabase(), actor: session.user.id },
      input: found,
    }))
    ? planPath(found.workspace.id)
    : undefined
}
