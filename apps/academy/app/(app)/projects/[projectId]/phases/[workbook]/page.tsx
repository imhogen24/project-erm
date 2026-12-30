import { shownDay } from "@imhogen/engine/fields/shown-day"
import Link from "next/link"
import { notFound } from "next/navigation"
import type { ReactNode } from "react"

import { BackLink } from "@imhogen/ui/components/back-link"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { Button } from "@imhogen/ui/components/ui/button"
import { AppFrame } from "@/components/app-frame"
import { FeeOwedNote } from "@/components/closing-fee/fee-owed-note"
import { LookBar } from "@/components/look/skeleton"
import { LookStreamed } from "@/components/look/streamed"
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
import { DecidePhase } from "@/components/phases/decide-phase"
import {
  FailedTestsBox,
  LimitationsBox,
} from "@/components/phases/failed-test-boxes"
import { MarksBox, SettledMarksBox } from "@/components/phases/mark-boxes"
import {
  ChecksBox,
  ReleaseBox,
  ReviewsBox,
  ScreensBox,
  SignOffBox,
} from "@/components/phases/phase-boxes"
import { PhaseStateLine } from "@/components/phases/phase-chip"
import {
  DecisionBar,
  MissingRows,
  PhaseGate,
  ShutPhase,
} from "@/components/phases/phase-gate"
import { PhaseSkeleton } from "@/components/phases/phase-skeleton"
import { ResultBox, SkippedBox } from "@/components/phases/result-boxes"
import { ReviewMinutesBox } from "@/components/phases/review-minutes-box"
import { SubmitPhase } from "@/components/phases/submit-phase"
import { SubmitThesisOnly } from "@/components/phases/submit-thesis-only"
import { EarlierVersionsBox } from "@/components/phases/version-boxes"
import { Line } from "@/components/table-line"
import { closingFeeLink } from "@/lib/closing-fee-page"
import { setupParts, waitOfPhase } from "@/lib/next-step"
import { changeMessages, isLast } from "@/lib/phase-changes"
import {
  failedChecksOf,
  holdsOf,
  missingToApprove,
  missingToPass,
  missingToSubmit,
} from "@/lib/phase-missing"
import { whyNotOpen } from "@/lib/phase-opens"
import { PASS_REASONS_ID, PHASE_STATE_ID } from "@/lib/phase-page"
import { isApproved } from "@/lib/phase-state"
import { dayOf } from "@/lib/project-calendar"
import { completenessPath, phasePath, projectPath } from "@/lib/project-paths"
import { phaseOfRoute, phaseTitle, type Phase } from "@/lib/project-routes"
import {
  enterProject,
  myContext,
  orNotFound,
  type EnteredProject,
} from "@/lib/projects"
// The tools and the app definition, before a screen is checked.
import "@/lib/tools"
import { phaseStatesOf } from "@/server/phases/phase-states"
import { readPhase, type PhaseView } from "@/server/phases/read-phase"
import { isStudentRole, supervisorOn } from "@/server/projects/project-people"
import { projectSetup } from "@/server/projects/project-setup"
import { isActive } from "@/server/projects/with-project"

function Sheet({
  projectId,
  phase,
  below,
  children,
}: {
  projectId: string
  phase: Phase
  below: ReactNode
  children: ReactNode
}) {
  return (
    <PageSheet
      above={
        <BackLink href={projectPath(projectId)} className="xl:hidden">
          Overview
        </BackLink>
      }
      title={phaseTitle(phase)}
      below={<div className="look-facts">{below}</div>}
    >
      {children}
    </PageSheet>
  )
}

// Why the phase is not open, and who must act, as Overview has it.
async function Shut({
  entered: { project, details, roles, isLeader },
  phase,
}: {
  entered: EnteredProject
  phase: Phase
}) {
  const { database } = await myContext()

  const [setup, opened, supervisor] = await Promise.all([
    projectSetup(database, project.id),
    phaseStatesOf(database, [project.id]),
    supervisorOn(database, project.id),
  ])

  const { opens, steps } = whyNotOpen({
    projectId: project.id,
    track: project.serviceTrack,
    workbook: phase.workbook,
    parts: setupParts(project.id, setup),
    opened,
    supervisor: supervisor?.name,
    teamKind: details.teamKind,
  })

  return (
    <ShutPhase
      opens={opens}
      steps={steps}
      reader={{
        isLeader,
        isStudent: roles.some(isStudentRole),
        isSupervisor: roles.includes("SUP"),
      }}
    />
  )
}

// What the first panel says over its rows, by who reads it: what is missing, or whom the
// phase waits for.
function gateWords(view: PhaseView, missing: number) {
  const { state, may, signOffs } = view
  const supervisor = signOffs.find(({ key }) => key === "SUP")

  const says = waitOfPhase(
    state,
    supervisor?.names[0] ?? "the supervisor"
  )?.says

  if (isApproved(state)) {
    return {
      headline: "Approved",
      says:
        supervisor?.date &&
        `${shownDay(dayOf(supervisor.date))}, by ${supervisor.names.join(", ")}`,
    }
  }

  if (state === "in_review") {
    return may.decide
      ? {
          headline: "Waits for your decision",
          says:
            view.submitted &&
            `Submitted ${shownDay(dayOf(view.submitted.at))}, by ${view.submitted.by}`,
        }
      : { headline: "Waits for the supervisor", says }
  }

  // What the supervisor asked for comes first on a phase that was sent back.
  const asked = state === "sent_back" ? supervisor?.comment : undefined

  return {
    headline: missing > 0 ? "What is missing" : "Nothing is missing",
    says: (asked || !may.fillIn) && (
      <>
        {asked && (
          <Line typed className="look-comment mb-1 block">
            {asked}
          </Line>
        )}
        {!may.fillIn && says}
      </>
    ),
  }
}

// The end of one phase: what is missing or who must act, then what the checks found, who
// signed and what the supervisor decided. The students sign and submit it, the confirmed
// supervisor decides, and everyone else on the project reads it. Once it is approved,
// a student may ask to change it, and the supervisor decides that here too, or puts
// the approved version back. When an earlier phase changed something it used, the
// students say what they checked, and the supervisor agrees or asks again. Where
// tests still fail, the students say why and may ask for a thesis-only pass themselves, and
// the last phase lists those tests. Whoever reads it opens the earlier versions from here.
async function PhasePage({
  entered,
  workbook,
}: {
  entered: EnteredProject
  workbook: string
}) {
  const projectId = entered.project.id

  const view = await orNotFound(
    readPhase({ ctx: await myContext(), input: { projectId, workbook } })
  )

  const { phase, state, may, mayChange, waitingId, changes } = view
  const { isOpened } = view
  const isSkipped = state === "skipped"
  const of = { projectId, workbook: phase.workbook }
  const title = phaseTitle(phase)
  const [newest] = changes

  // Said with a link from the day the last phase opens, and not only while it holds back
  // the final approval.
  const owesFee =
    isLast(entered.project.serviceTrack, phase.workbook) &&
    isOpened &&
    (await closingFeeLink(entered)).isOwed

  const holds = view.holds.filter(
    ({ why }) => !owesFee || why !== changeMessages.closingFeeOwed
  )

  const requested = newest?.decided ? undefined : newest
  const isInReview = state === "in_review"
  const isShut = state === "not_open"
  const isWorkedOn = !isShut && !isSkipped && !isApproved(state) && !isInReview

  // What the team still has to do, or once it is with the supervisor what stands against
  // an approval.
  const missing = isWorkedOn
    ? missingToSubmit(of, { ...view, holds })
    : isInReview
      ? [
          ...holdsOf(of, holds),
          ...[failedChecksOf(view.checks)].flatMap((each) => each ?? []),
        ]
      : []

  const missingMinutes = isInReview
    ? missingToApprove(of, view.reviewMinutes)
    : []

  const { thesisPass } = view
  const asksPass = thesisPass?.mayAsk === true

  const missingPass = asksPass
    ? missingToPass(of, { ...view, holds, refusal: thesisPass.refusal })
    : []

  const mayDecideNow = may.decide && waitingId !== undefined

  return (
    <Sheet
      projectId={projectId}
      phase={phase}
      below={
        <>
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
        </>
      }
    >
      <div className="look-phase-page">
        {isShut ? (
          isActive(entered.project) && <Shut entered={entered} phase={phase} />
        ) : isSkipped ? (
          view.skippedBy && (
            <SkippedBox projectId={projectId} by={view.skippedBy} />
          )
        ) : (
          <PhaseGate
            {...gateWords(view, missing.length)}
            checks={view.wasChecked ? view.checks : []}
            isJudged={isInReview}
            rows={
              mayDecideNow || !isInReview
                ? missing
                : [...missing, ...missingMinutes]
            }
            keepsOff={isWorkedOn}
            more={
              missingPass.length > 0 && (
                <section
                  id={PASS_REASONS_ID}
                  aria-label="For a thesis-only pass"
                >
                  <h3 className="look-gate-more">For a thesis-only pass</h3>
                  <MissingRows rows={missingPass} />
                </section>
              )
            }
          >
            {mayChange.putBack && view.replaced && (
              <PutVersionBack
                projectId={projectId}
                requestId={view.replaced.requestId}
                version={view.replaced.version}
              />
            )}
            {asksPass && (
              <SubmitThesisOnly
                {...of}
                title={title}
                isReady={thesisPass.isReady}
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
              <RequestChange {...of} title={title} screens={view.screens} />
            )}
          </PhaseGate>
        )}
        {owesFee && <FeeOwedNote projectId={projectId} />}
        {requested && (
          <ChangeRequestedBox change={requested}>
            {mayChange.decide ? (
              <DecideChange
                projectId={projectId}
                requestId={requested.id}
                title={title}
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
        {view.result && (
          <ResultBox projectId={projectId} result={view.result} />
        )}
        {view.limitations.length > 0 && (
          <LimitationsBox
            projectId={projectId}
            limitations={view.limitations}
          />
        )}
        {view.marks.open.length > 0 && (
          <MarksBox
            projectId={projectId}
            phase={phase}
            marks={view.marks.open}
            may={view.mayMark}
          />
        )}
        <div className="look-columns">
          <div className="look-column">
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
              <ChecksBox
                projectId={projectId}
                checks={view.checks}
                isOpened={isOpened}
                wasChecked={view.wasChecked}
                unstarted={
                  new Set(
                    view.screens.flatMap(({ toolId, state }) =>
                      state === "notStarted" ? [toolId] : []
                    )
                  )
                }
              />
            )}
            {!isSkipped && view.failedTests.length > 0 && (
              <FailedTestsBox
                {...of}
                tests={view.failedTests}
                possibleFrom={thesisPass?.from}
                mayExplain={may.fillIn}
              />
            )}
          </div>
          {!isSkipped && (
            <div className="look-column">
              {view.reviewMinutes && (
                <ReviewMinutesBox {...of} reviewMinutes={view.reviewMinutes} />
              )}
              <SignOffBox
                rows={view.signOffs}
                signing={{
                  ...of,
                  version: view.version,
                  isComplete: view.isComplete,
                }}
              />
              <ReleaseBox
                {...of}
                releases={view.releases}
                mayTick={may.fillIn}
                isIssued={isApproved(state)}
              />
            </div>
          )}
        </div>
        {view.reviews.length > 0 && <ReviewsBox reviews={view.reviews} />}
        {view.marks.closed.length > 0 && (
          <SettledMarksBox projectId={projectId} marks={view.marks.closed} />
        )}
        {changes.length > 0 && <ChangesBox changes={changes} />}
        {view.earlier.length > 0 && (
          <EarlierVersionsBox {...of} versions={view.earlier} />
        )}
        {mayDecideNow && (
          <DecisionBar checks={view.checks} off={missingMinutes}>
            <DecidePhase
              {...of}
              submissionId={waitingId}
              title={title}
              mayApprove={may.approve}
              isFinal={isLast(entered.project.serviceTrack, phase.workbook)}
              thesisOnly={may.openThesisOnly}
              isBlockedByMinutes={missingMinutes.length > 0}
            />
          </DecisionBar>
        )}
      </div>
    </Sheet>
  )
}

// Whether the person may see the project, and whether its route has the phase, is asked
// before anything is sent, so what is not theirs is a real 404.
export default async function Page({
  params,
}: {
  params: Promise<{ projectId: string; workbook: string }>
}) {
  const { projectId, workbook } = await params
  const entered = await enterProject(projectId)
  const phase = phaseOfRoute(entered.project.serviceTrack, workbook)

  if (!phase) {
    notFound()
  }

  return (
    <AppFrame project={entered} current={phasePath(projectId, phase.workbook)}>
      <LookStreamed
        skeleton={
          <Sheet
            projectId={projectId}
            phase={phase}
            below={<LookBar className="h-6 w-48 rounded-full" />}
          >
            <PhaseSkeleton />
          </Sheet>
        }
        content={PhasePage({ entered, workbook: phase.workbook })}
      />
    </AppFrame>
  )
}
