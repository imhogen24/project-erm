import { BackLink } from "@imhogen/ui/components/back-link"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { AppFrame } from "@/components/app-frame"
import { PhaseStateLine } from "@/components/phases/phase-chip"
import { ChaptersBox, ThesisTotalsBox } from "@/components/thesis/thesis-boxes"
import { ThesisDownload } from "@/components/thesis/thesis-download"
import { projectPath, thesisPath, thesisPdfPath } from "@/lib/project-paths"
import { enterProject, myContext, orNotFound } from "@/lib/projects"
// The tools and the app definition, before the chapters are read.
import "@/lib/tools"
import { readThesis } from "@/server/thesis/read-thesis"

// The thesis of a project: its ten chapters, whichever are left out and why, and how
// far the team is. Everyone on the project reads it, from the day the last phase opens.
export default async function Page({
  params,
}: {
  params: Promise<{ projectId: string }>
}) {
  const { projectId } = await params
  const opened = await enterProject(projectId)

  const { chapters, standing, totals } = await orNotFound(
    readThesis({ ctx: await myContext(), input: { projectId } })
  )

  return (
    <AppFrame project={opened} current={thesisPath(projectId)}>
      <PageSheet
        above={
          <BackLink href={projectPath(projectId)} className="xl:hidden">
            Overview
          </BackLink>
        }
        title="Thesis"
        actions={
          totals.started > 0 && (
            <ThesisDownload href={thesisPdfPath(projectId)} />
          )
        }
        below={
          <PhaseStateLine state={standing.state} version={standing.version} />
        }
      >
        <div className="@container relative flex flex-col gap-6">
          <ChaptersBox projectId={projectId} chapters={chapters} />
          <ThesisTotalsBox totals={totals} />
        </div>
      </PageSheet>
    </AppFrame>
  )
}
