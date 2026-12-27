import { BackLink } from "@imhogen/ui/components/back-link"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { AppFrame } from "@/components/app-frame"
import { PhaseStateLine } from "@/components/phases/phase-chip"
import {
  FeedbackBox,
  FeedbackTotalsBox,
} from "@/components/thesis/feedback-box"
import { ChaptersBox, ThesisTotalsBox } from "@/components/thesis/thesis-boxes"
import { ThesisDownload } from "@/components/thesis/thesis-download"
import { projectPath, thesisPath, thesisPdfPath } from "@/lib/project-paths"
import { enterProject, myContext, orNotFound } from "@/lib/projects"
// The tools and the app definition, before the chapters are read.
import "@/lib/tools"
import { readThesisReview } from "@/server/thesis/read-review"

// The thesis of a project: its ten chapters, whichever are left out and why, what the
// supervisor said of each, how far the team is, and the feedback on its defence. Everyone on the project reads it, from the day the last phase opens.
export default async function Page({
  params,
}: {
  params: Promise<{ projectId: string }>
}) {
  const { projectId } = await params
  const opened = await enterProject(projectId)

  const { chapters, standing, totals, feedback, today, may } = await orNotFound(
    readThesisReview({ ctx: await myContext(), input: { projectId } })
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
          // As the PDF itself: there is one once a chapter that is not left out is started.
          chapters.some(
            ({ isStarted, leftOut }) => isStarted && leftOut === undefined
          ) && <ThesisDownload href={thesisPdfPath(projectId)} />
        }
        below={
          <PhaseStateLine state={standing.state} version={standing.version} />
        }
      >
        <div className="@container relative flex flex-col gap-6">
          <ChaptersBox projectId={projectId} chapters={chapters} />
          <ThesisTotalsBox totals={totals} />
          <FeedbackBox
            projectId={projectId}
            points={feedback}
            chapters={chapters}
            today={today}
            may={may}
          />
          <FeedbackTotalsBox totals={totals} />
        </div>
      </PageSheet>
    </AppFrame>
  )
}
