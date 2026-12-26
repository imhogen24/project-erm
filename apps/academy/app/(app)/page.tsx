import { redirect } from "next/navigation"

import { AppFrame } from "@/components/app-frame"
import { YourProjects } from "@/components/your-projects"
import { groupPath, GROUPS_PATH } from "@/lib/groups"
import { amStaff, listMyGroups } from "@/lib/my-groups"
import { listMyWorkspaces } from "@/lib/workspaces"
import { workspacePath } from "@/lib/workspace-path"

// Where the person starts: IMHOGEN's staff on the departments and associations,
// anyone in a workspace on the one they joined first, and a contact with none
// on their department's or association's page. Someone with none of these stays
// here.
export default async function Page() {
  if (await amStaff()) {
    redirect(GROUPS_PATH)
  }

  const [first] = await listMyWorkspaces()

  if (first) {
    redirect(workspacePath(first.workspace.id))
  }

  const [group] = await listMyGroups()

  if (group) {
    redirect(groupPath(group.id))
  }

  return (
    <AppFrame>
      <YourProjects />
    </AppFrame>
  )
}
