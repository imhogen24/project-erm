import { BackLink } from "@imhogen/ui/components/back-link"
import { EmptyState } from "@imhogen/ui/components/empty-state"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { AppFrame } from "@/components/app-frame"
import { StartLinkedForm } from "@/components/linked/start-linked-form"
import { dayOf } from "@/lib/project-calendar"
import { linkedPath } from "@/lib/project-paths"
import { enterProject, myContext, orNotFound } from "@/lib/projects"
import { readStart } from "@/server/linked/read-linked"
import { listTeamGroups } from "@/server/projects/team-group"

// The leader starts a project from one result here. Anyone else gets the 404.
export default async function Page({
  params,
}: {
  params: Promise<{ projectId: string; resultId: string }>
}) {
  const { projectId, resultId } = await params
  const opened = await enterProject(projectId)
  const ctx = await myContext()

  const [view, groups] = await Promise.all([
    orNotFound(readStart({ ctx, input: { projectId, resultId } })),
    listTeamGroups(ctx.database),
  ])

  return (
    <AppFrame project={opened} current={linkedPath(projectId)}>
      <PageSheet
        above={
          <BackLink href={linkedPath(projectId)}>Linked projects</BackLink>
        }
        title="Start a linked project"
      >
        {view.refused === undefined ? (
          <StartLinkedForm
            sourceId={projectId}
            resultId={resultId}
            startsAs={view.startsAs}
            today={dayOf(new Date())}
            {...groups}
            students={view.students}
            supervisor={view.supervisor}
          />
        ) : (
          <EmptyState drawing="bracket" title={view.refused} />
        )}
      </PageSheet>
    </AppFrame>
  )
}
