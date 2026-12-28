import { AppFrame } from "@/components/app-frame"
import { YourProjects } from "@/components/your-projects"
import { listSupervisorLinks } from "@/lib/my-groups"
import { listFinanceLinks } from "@/lib/my-vouchers"
import { listAllMyProjects } from "@/lib/projects"
import { listMyWorkspaces } from "@/lib/workspaces"

// Every project the person is on, for someone in no workspace, such as a
// supervisor or an observer. With no project either, they make a workspace
// here, unless they confirm supervisors or are finance staff, who need none.
export default async function Page() {
  const [projects, workspaces, supervisorLinks, financeLinks] =
    await Promise.all([
      listAllMyProjects(),
      listMyWorkspaces(),
      listSupervisorLinks(),
      listFinanceLinks(),
    ])

  return (
    <AppFrame>
      <YourProjects
        projects={projects.map(({ workspace, ...project }) => ({
          ...project,
          workspace: workspace?.name,
        }))}
        needsWorkspace={
          workspaces.length === 0 &&
          supervisorLinks.length === 0 &&
          financeLinks.length === 0
        }
      />
    </AppFrame>
  )
}
