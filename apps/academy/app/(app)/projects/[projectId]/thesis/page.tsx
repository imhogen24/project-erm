import type { ComponentProps } from "react"
import { BackLink } from "@imhogen/ui/components/back-link"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { AppFrame } from "@/components/app-frame"
import { LookGhost } from "@/components/look/ghost"
import { LookPart } from "@/components/look/part"
import { PhaseStateLine } from "@/components/phases/phase-state-line"
import { ListSkeleton } from "@/components/phases/phase-skeleton"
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
import { checkHasThesis } from "@/server/thesis/read-thesis"
import { readThesisReview } from "@/server/thesis/read-review"

function Sheet({
  projectId,
  ...sheet
}: { projectId: string } & Pick<
  ComponentProps<typeof PageSheet>,
  "actions" | "below" | "children"
>) {
  return (
    <PageSheet
      above={
        <BackLink href={projectPath(projectId)} className="xl:hidden">
          Overview
        </BackLink>
      }
      title="Thesis"
      {...sheet}
    />
  )
}

async function WholeThesis({ projectId }: { projectId: string }) {
  const { chapters, standing, totals, feedback, today, may } = await orNotFound(
    readThesisReview({ ctx: await myContext(), input: { projectId } })
  )

  return (
    <Sheet
      projectId={projectId}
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
      <div className="look-page look-phase-page">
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
    </Sheet>
  )
}

// The thesis of a project: its ten chapters, whichever are left out and why, what the
// supervisor said of each, how far the team is, and the feedback on its defence. Everyone
// on the project reads it, from the day the last phase opens: until then there is no such
// page, which is known before anything of it is sent.
export default async function Page({
  params,
}: {
  params: Promise<{ projectId: string }>
}) {
  const { projectId } = await params
  const opened = await enterProject(projectId)

  await orNotFound(
    checkHasThesis({ ctx: await myContext(), input: { projectId } })
  )

  return (
    <AppFrame project={opened} current={thesisPath(projectId)}>
      <LookPart
        ghost={
          <Sheet
            projectId={projectId}
            below={<LookGhost className="my-1 w-40" />}
          >
            <ListSkeleton />
          </Sheet>
        }
        read={() => WholeThesis({ projectId })}
      />
    </AppFrame>
  )
}
