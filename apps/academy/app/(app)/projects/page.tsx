import { AppFrame } from "@/components/app-frame"
import { YourProjects } from "@/components/your-projects"
import { listSupervisorLinks } from "@/lib/my-groups"
import { countWaiting } from "@/lib/my-inbox"
import { listFinanceLinks } from "@/lib/my-vouchers"
import { countMyReviews, listAllMyProjects } from "@/lib/projects"
import { listMyWorkspaces } from "@/lib/workspaces"

// Every project the person is on, for someone in no workspace, such as a
// supervisor or an observer. With no project either, they make a workspace
// here, unless they confirm supervisors or are finance staff, who need none.
export default async function Page() {
  // The frame asks for these too, and each is read once. So the page is sent whole.
  const [
    projects,
    waiting,
    workspaces,
    supervisorLinks,
    financeLinks,
    reviews,
  ] = await Promise.all([
    listAllMyProjects(),
    countWaiting(),
    listMyWorkspaces(),
    listSupervisorLinks(),
    listFinanceLinks(),
    countMyReviews(),
  ])

  return (
    <AppFrame>
      <YourProjects
        projects={projects.map(({ workspace, ...project }) => ({
          ...project,
          waiting: waiting(project.id),
          workspace: workspace?.name,
        }))}
        toReview={reviews.waiting}
        needsWorkspace={
          workspaces.length === 0 &&
          supervisorLinks.length === 0 &&
          financeLinks.length === 0
        }
      />
    </AppFrame>
  )
}
