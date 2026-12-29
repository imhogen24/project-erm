import { Suspense } from "react"

import { AppFrame } from "@/components/app-frame"
import { YourProjects, YourProjectsSkeleton } from "@/components/your-projects"
import { listSupervisorLinks } from "@/lib/my-groups"
import { countWaiting } from "@/lib/my-inbox"
import { listFinanceLinks } from "@/lib/my-vouchers"
import { countMyReviews, listAllMyProjects } from "@/lib/projects"
import { listMyWorkspaces } from "@/lib/workspaces"

// Every project the person is on, for someone in no workspace, such as a
// supervisor or an observer. With no project either, they make a workspace
// here, unless they confirm supervisors or are finance staff, who need none.
async function Projects() {
  const [
    projects,
    workspaces,
    supervisorLinks,
    financeLinks,
    reviews,
    waiting,
  ] = await Promise.all([
    listAllMyProjects(),
    listMyWorkspaces(),
    listSupervisorLinks(),
    listFinanceLinks(),
    countMyReviews(),
    countWaiting(),
  ])

  return (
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
  )
}

export default function Page() {
  return (
    <AppFrame>
      <Suspense fallback={<YourProjectsSkeleton />}>
        <Projects />
      </Suspense>
    </AppFrame>
  )
}
