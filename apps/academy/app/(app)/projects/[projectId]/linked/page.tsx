import { BackLink } from "@imhogen/ui/components/back-link"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { AppFrame } from "@/components/app-frame"
import { ResultsTable } from "@/components/linked/results-table"
import { linkedPath, projectPath } from "@/lib/project-paths"
import { enterProject, myContext, orNotFound } from "@/lib/projects"
import { readLinked } from "@/server/linked/read-linked"

// What a project's approved work gives that can start another project. Everyone on the
// project reads it, and its leader starts one. A route that gives nothing has no such
// page.
export default async function Page({
  params,
}: {
  params: Promise<{ projectId: string }>
}) {
  const { projectId } = await params
  const opened = await enterProject(projectId)

  const { rows, started, whyNone } = await orNotFound(
    readLinked({ ctx: await myContext(), input: { projectId } })
  )

  return (
    <AppFrame project={opened} current={linkedPath(projectId)}>
      <PageSheet
        above={
          <BackLink href={projectPath(projectId)} className="xl:hidden">
            Overview
          </BackLink>
        }
        title="Linked projects"
        below={
          rows.length > 0 && (
            <p className="text-sm text-muted-foreground">
              {started} of {rows.length} started
            </p>
          )
        }
      >
        <ResultsTable projectId={projectId} rows={rows} whyNone={whyNone} />
      </PageSheet>
    </AppFrame>
  )
}
