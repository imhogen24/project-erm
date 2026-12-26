import { notFound } from "next/navigation"

import { BackLink } from "@imhogen/ui/components/back-link"
import { EmptyState } from "@imhogen/ui/components/empty-state"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { AppFrame } from "@/components/app-frame"
import { ProjectForm } from "@/components/projects/project-form"
import { dayOf } from "@/lib/project-calendar"
import { emptyProjectForm } from "@/lib/project-fields"
import { newProjectPath } from "@/lib/project-paths"
import { myContext } from "@/lib/projects"
import { workspacePath } from "@/lib/workspace-path"
import { enterWorkspace } from "@/lib/workspaces"
import { saysStudent, whyNoNewProject } from "@/server/projects/create-project"
import { listTeamGroups, ownDepartment } from "@/server/projects/team-group"

// A student of the workspace starts a project here. Anyone else gets the 404.
export default async function Page({
  params,
}: {
  params: Promise<{ workspaceId: string }>
}) {
  const { workspaceId } = await params
  const entered = await enterWorkspace(workspaceId)
  const { database, actor } = await myContext()

  if (!(await saysStudent(database, actor))) {
    notFound()
  }

  const [refused, groups, department] = await Promise.all([
    whyNoNewProject(database, entered.workspace),
    listTeamGroups(database),
    ownDepartment(database, actor),
  ])

  return (
    <AppFrame entered={entered} current={newProjectPath(workspaceId)}>
      <PageSheet
        above={
          <BackLink href={workspacePath(workspaceId)}>Your projects</BackLink>
        }
        title="Start new project"
      >
        {refused ? (
          <EmptyState drawing="bracket" title={refused} />
        ) : (
          <ProjectForm
            startsAs={{ ...emptyProjectForm, group: department ?? "" }}
            rules={{ today: dayOf(new Date()) }}
            {...groups}
            target={{ workspaceId }}
          />
        )}
      </PageSheet>
    </AppFrame>
  )
}
