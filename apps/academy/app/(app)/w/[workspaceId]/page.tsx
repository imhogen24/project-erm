import { Suspense } from "react"

import { AppFrame } from "@/components/app-frame"
import { YourProjects, YourProjectsSkeleton } from "@/components/your-projects"
import { countWaiting } from "@/lib/my-inbox"
import { planPath } from "@/lib/plan-page"
import { newProjectPath } from "@/lib/project-paths"
import { countMyReviews, myContext } from "@/lib/projects"
import { enterWorkspace, type EnteredWorkspace } from "@/lib/workspaces"
import { saysStudent, whyNoNewProject } from "@/server/projects/create-project"
import { listMyProjects } from "@/server/projects/list-projects"

async function Projects({ entered }: { entered: EnteredWorkspace }) {
  const workspaceId = entered.workspace.id
  const ctx = await myContext()

  const [projects, isStudent, refused, reviews, waiting] = await Promise.all([
    listMyProjects({ ctx, input: { workspaceId } }),
    saysStudent(ctx.database, ctx.actor),
    whyNoNewProject(ctx.database, entered.workspace),
    countMyReviews(),
    countWaiting(),
  ])

  return (
    <YourProjects
      projects={projects.map(({ workspace, ...project }) => ({
        ...project,
        waiting: waiting(project.id),
        workspace: workspace?.id === workspaceId ? undefined : workspace?.name,
      }))}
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
    />
  )
}

// Whether the person is in the workspace is asked before anything is sent, so another one
// is a real 404. The rest is read under its shape.
export default async function Page({
  params,
}: {
  params: Promise<{ workspaceId: string }>
}) {
  const { workspaceId } = await params
  const entered = await enterWorkspace(workspaceId)

  return (
    <AppFrame entered={entered}>
      <Suspense fallback={<YourProjectsSkeleton />}>
        <Projects entered={entered} />
      </Suspense>
    </AppFrame>
  )
}
