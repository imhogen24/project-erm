import { AppFrame } from "@/components/app-frame"
import { YourProjects } from "@/components/your-projects"
import { planPath } from "@/lib/plan-page"
import { newProjectPath } from "@/lib/project-paths"
import { myContext } from "@/lib/projects"
import { enterWorkspace } from "@/lib/workspaces"
import { saysStudent, whyNoNewProject } from "@/server/projects/create-project"
import { listMyProjects } from "@/server/projects/list-projects"

export default async function Page({
  params,
}: {
  params: Promise<{ workspaceId: string }>
}) {
  const { workspaceId } = await params
  const entered = await enterWorkspace(workspaceId)
  const ctx = await myContext()

  const [projects, isStudent, refused] = await Promise.all([
    listMyProjects({ ctx, input: { workspaceId } }),
    saysStudent(ctx.database, ctx.actor),
    whyNoNewProject(ctx.database, entered.workspace),
  ])

  return (
    <AppFrame entered={entered}>
      <YourProjects
        projects={projects.map(({ workspace, ...project }) => ({
          ...project,
          workspace:
            workspace?.id === workspaceId ? undefined : workspace?.name,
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
      />
    </AppFrame>
  )
}
