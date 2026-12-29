import { AppFrame } from "@/components/app-frame"
import { YourProjects } from "@/components/your-projects"
import { countWaiting } from "@/lib/my-inbox"
import { planPath } from "@/lib/plan-page"
import { newProjectPath } from "@/lib/project-paths"
import { countMyReviews, listAllMyProjects, myContext } from "@/lib/projects"
import { enterWorkspace } from "@/lib/workspaces"
import { saysStudent, whyNoNewProject } from "@/server/projects/create-project"
import { workspaceFirst } from "@/server/projects/list-projects"

// The person's projects, those of this workspace first. Whether the person is in the
// workspace is asked before anything is sent, so another one is a real 404.
export default async function Page({
  params,
}: {
  params: Promise<{ workspaceId: string }>
}) {
  const { workspaceId } = await params
  const entered = await enterWorkspace(workspaceId)
  const { database, actor } = await myContext()

  const [mine, waiting, reviews, isStudent, refused] = await Promise.all([
    // The frame asks for these three too, and each is read once. So the page is sent
    // whole.
    listAllMyProjects(),
    countWaiting(),
    countMyReviews(),
    saysStudent(database, actor),
    whyNoNewProject(database, entered.workspace),
  ])

  return (
    <AppFrame entered={entered}>
      <YourProjects
        projects={workspaceFirst(mine, workspaceId).map(
          ({ workspace, ...project }) => ({
            ...project,
            waiting: waiting(project.id),
            workspace:
              workspace?.id === workspaceId ? undefined : workspace?.name,
          })
        )}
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
    </AppFrame>
  )
}
