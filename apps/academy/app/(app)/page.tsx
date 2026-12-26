import { redirect } from "next/navigation"

import { AppFrame } from "@/components/app-frame"
import { YourProjects } from "@/components/your-projects"
import { SUPERVISORS_PATH } from "@/lib/groups"
import { amStaff, listMyGroups } from "@/lib/my-groups"
import { listMyWorkspaces } from "@/lib/workspaces"
import { workspacePath } from "@/lib/workspace-path"

// Where the person starts: IMHOGEN's staff on the supervisors to confirm, anyone
// in a workspace on the one they joined first, and a contact with none on the
// supervisors to confirm. Someone with none of these, such as a contact who was
// removed, makes a workspace here.
export default async function Page() {
  if (await amStaff()) {
    redirect(SUPERVISORS_PATH)
  }

  const [first] = await listMyWorkspaces()

  if (first) {
    redirect(workspacePath(first.workspace.id))
  }

  if ((await listMyGroups()).length > 0) {
    redirect(SUPERVISORS_PATH)
  }

  return (
    <AppFrame>
      <YourProjects hasWorkspace={false} />
    </AppFrame>
  )
}
