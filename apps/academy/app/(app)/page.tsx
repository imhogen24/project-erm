import { redirect } from "next/navigation"

import { AppFrame } from "@/components/app-frame"
import { YourProjects } from "@/components/your-projects"
import { listMyWorkspaces } from "@/lib/workspaces"
import { workspacePath } from "@/lib/workspace-path"

// Opens the workspace the person joined first. Someone in none stays here.
export default async function Page() {
  const [first] = await listMyWorkspaces()

  if (first) {
    redirect(workspacePath(first.workspace.id))
  }

  return (
    <AppFrame>
      <YourProjects />
    </AppFrame>
  )
}
