import { shownDay } from "@imhogen/engine/fields/shown-day"

import { BackLink } from "@imhogen/ui/components/back-link"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { AppFrame } from "@/components/app-frame"
import { DecidePhase } from "@/components/phases/decide-phase"
import {
  ChecksBox,
  ReleaseBox,
  ReviewsBox,
  ScreensBox,
  SignOffBox,
} from "@/components/phases/phase-boxes"
import { PhaseChip } from "@/components/phases/phase-chip"
import { SubmitPhase } from "@/components/phases/submit-phase"
import { PHASE_STATE_ID } from "@/lib/phase-page"
import { phasePath, projectPath } from "@/lib/project-paths"
import { phaseTitle } from "@/lib/project-routes"
import { enterProject, myContext, orNotFound } from "@/lib/projects"
// The tools and the app definition, before a screen is checked.
import "@/lib/tools"
import { readPhase } from "@/server/phases/read-phase"

// The end of one phase: what is missing, what the checks found, who signed and
// what the supervisor decided. The students sign and submit it, the confirmed
// supervisor decides, and everyone else on the project reads it.
export default async function Page({
  params,
}: {
  params: Promise<{ projectId: string; workbook: string }>
}) {
  const { projectId, workbook } = await params
  const opened = await enterProject(projectId)

  const view = await orNotFound(
    readPhase({ ctx: await myContext(), input: { projectId, workbook } })
  )

  const { phase, state, may, waitingId } = view
  const isOpened = state !== "not_open"
  const of = { projectId, workbook: phase.workbook }

  return (
    <AppFrame project={opened} current={phasePath(projectId, phase.workbook)}>
      <PageSheet
        above={
          <BackLink href={projectPath(projectId)} className="xl:hidden">
            Overview
          </BackLink>
        }
        title={phaseTitle(phase)}
        below={
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-muted-foreground">
            {/* Takes the focus once the phase is submitted. */}
            <span id={PHASE_STATE_ID} tabIndex={-1} className="outline-none">
              <PhaseChip state={state} />
            </span>
            <span>{phase.gate}</span>
            <span>
              {view.targetDate
                ? `Target date ${shownDay(view.targetDate)}`
                : "No target date yet"}
            </span>
          </div>
        }
        actions={
          may.decide && waitingId ? (
            <DecidePhase
              {...of}
              submissionId={waitingId}
              title={phaseTitle(phase)}
            />
          ) : (
            <SubmitPhase
              {...of}
              mayFillIn={may.fillIn}
              isReady={view.isReadyToSubmit}
            />
          )
        }
      >
        <div className="@container relative flex flex-col gap-6">
          <ScreensBox
            projectId={projectId}
            screens={view.screens}
            noScreens={view.noScreens}
            isOpened={isOpened}
          />
          <ChecksBox
            projectId={projectId}
            checks={view.checks}
            isOpened={isOpened}
          />
          <ReleaseBox
            {...of}
            releases={view.releases}
            mayTick={may.fillIn}
            isIssued={state === "approved"}
          />
          <SignOffBox
            {...of}
            rows={view.signOffs}
            version={view.version}
            isComplete={view.isComplete}
          />
          {view.reviews.length > 0 && <ReviewsBox reviews={view.reviews} />}
        </div>
      </PageSheet>
    </AppFrame>
  )
}
