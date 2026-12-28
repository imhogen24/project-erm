import { shownDay } from "@imhogen/engine/fields/shown-day"
import Link from "next/link"

import { BackLink } from "@imhogen/ui/components/back-link"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { Button } from "@imhogen/ui/components/ui/button"
import { AppFrame } from "@/components/app-frame"
import { FeeOwedNote } from "@/components/closing-fee/fee-owed-note"
import { DecidePhase } from "@/components/phases/decide-phase"
import {
  ChecksBox,
  ReleaseBox,
  ReviewsBox,
  ScreensBox,
  SignOffBox,
} from "@/components/phases/phase-boxes"
import {
  ChangeRequestedBox,
  ChangesBox,
} from "@/components/phases/change-boxes"
import {
  DecideChange,
  PutVersionBack,
  RequestChange,
  WithdrawChange,
} from "@/components/phases/change-phase"
import {
  FailedTestsBox,
  LimitationsBox,
} from "@/components/phases/failed-test-boxes"
import { MarksBox, SettledMarksBox } from "@/components/phases/mark-boxes"
import { PhaseStateLine } from "@/components/phases/phase-chip"
import { ResultBox, SkippedBox } from "@/components/phases/result-boxes"
import { ReviewMinutesBox } from "@/components/phases/review-minutes-box"
import { EarlierVersionsBox } from "@/components/phases/version-boxes"
import { SubmitPhase } from "@/components/phases/submit-phase"
import { SubmitThesisOnly } from "@/components/phases/submit-thesis-only"
import { closingFeeLink } from "@/lib/closing-fee-page"
import { changeMessages, isLast } from "@/lib/phase-changes"
import { PHASE_STATE_ID } from "@/lib/phase-page"
import { isApproved } from "@/lib/phase-state"
import { completenessPath, phasePath, projectPath } from "@/lib/project-paths"
import { phaseTitle } from "@/lib/project-routes"
import { enterProject, myContext, orNotFound } from "@/lib/projects"
// The tools and the app definition, before a screen is checked.
import "@/lib/tools"
import { readPhase } from "@/server/phases/read-phase"

// The end of one phase: what is missing, what the checks found, who signed and
// what the supervisor decided. The students sign and submit it, the confirmed
// supervisor decides, and everyone else on the project reads it. Once it is approved,
// a student may ask to change it, and the supervisor decides that here too, or puts
// the approved version back. When an earlier phase changed something it used, the
// students say what they checked, and the supervisor agrees or asks again. A bad
// result is first on the page, and the supervisor may then open only the thesis. Where
// tests still fail, the students say why and may ask for that themselves, and the last
// phase lists those tests. Whoever reads it opens the earlier versions from here.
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

  const { phase, state, may, mayChange, waitingId, changes } = view
  const { isOpened } = view
  const isSkipped = state === "skipped"
  const of = { projectId, workbook: phase.workbook }
  const [newest] = changes

  // Said with a link from the day the last phase opens, and not only while it holds back
  // the final approval.
  const owesFee =
    isLast(opened.project.serviceTrack, phase.workbook) &&
    isOpened &&
    (await closingFeeLink(opened)).isOwed

  const held = view.held.filter(
    (why) => !owesFee || why !== changeMessages.closingFeeOwed
  )

  const requested = newest?.decided ? undefined : newest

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
            {/* Takes the focus once the phase is submitted, or a request to
                change it is withdrawn. */}
            <span id={PHASE_STATE_ID} tabIndex={-1} className="outline-none">
              <PhaseStateLine state={state} version={view.approvedVersion} />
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
          <>
            {mayChange.putBack && view.replaced && (
              <PutVersionBack
                projectId={projectId}
                requestId={view.replaced.requestId}
                version={view.replaced.version}
              />
            )}
            {may.decide && waitingId ? (
              <DecidePhase
                {...of}
                submissionId={waitingId}
                title={phaseTitle(phase)}
                mayApprove={may.approve}
                isFinal={isLast(opened.project.serviceTrack, phase.workbook)}
                thesisOnly={may.openThesisOnly}
                isBlockedByMinutes={
                  view.reviewMinutes !== undefined &&
                  !view.reviewMinutes.isReady
                }
              />
            ) : (
              <>
                {view.thesisPass?.mayAsk && (
                  <SubmitThesisOnly
                    {...of}
                    title={phaseTitle(phase)}
                    isReady={view.thesisPass.isReady}
                  />
                )}
                {may.checkCompleteness && (
                  <Button asChild variant="secondary">
                    <Link href={completenessPath(projectId, phase.workbook)}>
                      Check completeness
                    </Link>
                  </Button>
                )}
                <SubmitPhase
                  {...of}
                  mayFillIn={may.fillIn}
                  isReady={view.isReadyToSubmit}
                />
                {mayChange.ask && (
                  <RequestChange
                    {...of}
                    title={phaseTitle(phase)}
                    screens={view.screens}
                  />
                )}
              </>
            )}
          </>
        }
      >
        <div className="@container relative flex flex-col gap-6">
          {view.limitations.length > 0 && (
            <LimitationsBox
              projectId={projectId}
              limitations={view.limitations}
            />
          )}
          {view.result && (
            <ResultBox projectId={projectId} result={view.result} />
          )}
          {view.skippedBy && (
            <SkippedBox projectId={projectId} by={view.skippedBy} />
          )}
          {owesFee && <FeeOwedNote projectId={projectId} />}
          {held.length > 0 && (
            <div
              role="status"
              data-tone="error"
              className="note-panel flex flex-col gap-1 text-sm"
            >
              {held.map((why) => (
                <p key={why}>{why}</p>
              ))}
            </div>
          )}
          {requested && (
            <ChangeRequestedBox change={requested}>
              {mayChange.decide ? (
                <DecideChange
                  projectId={projectId}
                  requestId={requested.id}
                  title={phaseTitle(phase)}
                />
              ) : (
                mayChange.withdraw && (
                  <WithdrawChange
                    projectId={projectId}
                    requestId={requested.id}
                  />
                )
              )}
            </ChangeRequestedBox>
          )}
          {view.marks.open.length > 0 && (
            <MarksBox
              projectId={projectId}
              phase={phase}
              marks={view.marks.open}
              may={view.mayMark}
            />
          )}
          {/* One that was skipped before it opened has none to read. */}
          {(isOpened || !isSkipped) && (
            <ScreensBox
              projectId={projectId}
              screens={view.screens}
              noScreens={view.noScreens}
              isOpened={isOpened}
              replaced={view.replaced}
            />
          )}
          {!isSkipped && (
            <>
              <ChecksBox
                projectId={projectId}
                checks={view.checks}
                isOpened={isOpened}
                wasChecked={view.wasChecked}
              />
              {view.reviewMinutes && (
                <ReviewMinutesBox {...of} reviewMinutes={view.reviewMinutes} />
              )}
              {view.failedTests.length > 0 && (
                <FailedTestsBox
                  {...of}
                  tests={view.failedTests}
                  possibleFrom={view.thesisPass?.from}
                  mayExplain={may.fillIn}
                />
              )}
              <ReleaseBox
                {...of}
                releases={view.releases}
                mayTick={may.fillIn}
                isIssued={isApproved(state)}
              />
              <SignOffBox
                rows={view.signOffs}
                signing={{
                  ...of,
                  version: view.version,
                  isComplete: view.isComplete,
                }}
              />
            </>
          )}
          {view.reviews.length > 0 && <ReviewsBox reviews={view.reviews} />}
          {view.marks.closed.length > 0 && (
            <SettledMarksBox projectId={projectId} marks={view.marks.closed} />
          )}
          {changes.length > 0 && <ChangesBox changes={changes} />}
          {view.earlier.length > 0 && (
            <EarlierVersionsBox {...of} versions={view.earlier} />
          )}
        </div>
      </PageSheet>
    </AppFrame>
  )
}
