import { Suspense } from "react"

import { AppFrame } from "@/components/app-frame"
import {
  ProjectRows,
  ProjectRowsSkeleton,
  YourProjects,
} from "@/components/your-projects"
import { listSupervisorLinks } from "@/lib/my-groups"
import { countWaiting } from "@/lib/my-inbox"
import { listFinanceLinks } from "@/lib/my-vouchers"
import { countMyReviews, listAllMyProjects } from "@/lib/projects"
import { listMyWorkspaces } from "@/lib/workspaces"

async function Rows() {
  const [projects, waiting] = await Promise.all([
    listAllMyProjects(),
    countWaiting(),
  ])

  return (
    <ProjectRows
      projects={projects.map(({ workspace, ...project }) => ({
        ...project,
        waiting: waiting(project.id),
        workspace: workspace?.name,
      }))}
    />
  )
}

// Every project the person is on, for someone in no workspace, such as a
// supervisor or an observer. With no project either, they make a workspace
// here, unless they confirm supervisors or are finance staff, who need none.
export default async function Page() {
  // The frame asks for these too, and each is read once.
  const [projects, workspaces, supervisorLinks, financeLinks, reviews] =
    await Promise.all([
      listAllMyProjects(),
      listMyWorkspaces(),
      listSupervisorLinks(),
      listFinanceLinks(),
      countMyReviews(),
    ])

  return (
    <AppFrame>
      <YourProjects
        count={projects.length}
        toReview={reviews.waiting}
        needsWorkspace={
          workspaces.length === 0 &&
          supervisorLinks.length === 0 &&
          financeLinks.length === 0
        }
      >
        <Suspense fallback={<ProjectRowsSkeleton count={projects.length} />}>
          <Rows />
        </Suspense>
      </YourProjects>
    </AppFrame>
  )
}
