import { Suspense } from "react"

import { AppFrame } from "@/components/app-frame"
import {
  ProjectRows,
  ProjectRowsSkeleton,
  YourProjects,
} from "@/components/your-projects"
import { countWaiting } from "@/lib/my-inbox"
import { planPath } from "@/lib/plan-page"
import { newProjectPath } from "@/lib/project-paths"
import { countMyReviews, listAllMyProjects, myContext } from "@/lib/projects"
import { enterWorkspace } from "@/lib/workspaces"
import { saysStudent, whyNoNewProject } from "@/server/projects/create-project"
import { listMyProjects } from "@/server/projects/list-projects"

// The person's projects, those of this workspace first.
async function Rows({ workspaceId }: { workspaceId: string }) {
  const [projects, waiting] = await Promise.all([
    listMyProjects({ ctx: await myContext(), input: { workspaceId } }),
    countWaiting(),
  ])

  return (
    <ProjectRows
      projects={projects.map(({ workspace, ...project }) => ({
        ...project,
        waiting: waiting(project.id),
        workspace: workspace?.id === workspaceId ? undefined : workspace?.name,
      }))}
    />
  )
}

// Whether the person is in the workspace is asked before anything is sent, so another one
// is a real 404. The head is read before the list, whose shape stands under it meanwhile.
export default async function Page({
  params,
}: {
  params: Promise<{ workspaceId: string }>
}) {
  const { workspaceId } = await params
  const entered = await enterWorkspace(workspaceId)
  const { database, actor } = await myContext()

  const [mine, reviews, isStudent, refused] = await Promise.all([
    // The frame asks for these two too, and each is read once.
    listAllMyProjects(),
    countMyReviews(),
    saysStudent(database, actor),
    whyNoNewProject(database, entered.workspace),
  ])

  return (
    <AppFrame entered={entered}>
      <YourProjects
        count={mine.length}
        start={
          isStudent
            ? {
                href: newProjectPath(workspaceId),
                refused,
                plans: planPath(workspaceId),
              }
            : undefined
        }
        toReview={reviews.waiting}
      >
        <Suspense fallback={<ProjectRowsSkeleton count={mine.length} />}>
          <Rows workspaceId={workspaceId} />
        </Suspense>
      </YourProjects>
    </AppFrame>
  )
}
