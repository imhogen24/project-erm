import { shownDay } from "@imhogen/engine/fields/shown-day"
import Link from "next/link"
import type { ReactNode } from "react"

import { EmptyState } from "@imhogen/ui/components/empty-state"
import { Button } from "@imhogen/ui/components/ui/button"
import { DecisionState } from "@/components/reviews/just-decided"
import { LookState } from "@/components/look/state"
import { LookBlock, LookNothing } from "@/components/look/block"
import {
  LookList,
  LookListAction,
  LookListFact,
  LookListName,
  LookListRow,
  LookListState,
} from "@/components/look/list"
import { LookWait } from "@/components/look/wait"
import { Line } from "@/components/table-line"
import { WaitingPlansBox } from "@/components/test-plan/waiting-plans-box"
import { WaitingThesesBox } from "@/components/thesis/waiting-theses-box"
import { dayOf } from "@/lib/project-calendar"
import { phasePath } from "@/lib/project-paths"
import { phaseTitle, type Phase } from "@/lib/project-routes"
import { toolTitle } from "@/lib/tool-id"
import type {
  DecidedReview,
  Reviews,
  WaitingChange,
  WaitingMark,
  WaitingReview,
} from "@/lib/work-screens"

const shown = (time: Date) => shownDay(dayOf(time))

function ProjectName({ project }: Pick<WaitingReview, "project">) {
  return (
    <LookListName label="Project">
      <span className="look-list-title">{project.name}</span>
      <span className="tabular-nums">{project.code}</span>
    </LookListName>
  )
}

function PhaseFact({
  phase,
  state,
  children,
}: {
  phase: Phase
  // Why it is here, with its ring.
  state: ReactNode
  children?: ReactNode
}) {
  return (
    <LookListFact label="Phase">
      <span className="text-(--text-body)">{phaseTitle(phase)}</span>
      <span className="look-together">
        <span>{phase.gate}</span>
        {state}
      </span>
      {children}
    </LookListFact>
  )
}

// Since when it waits, by whom, and how much of the time a supervisor has is used.
function SinceFact({
  label,
  since,
  by,
  now,
}: {
  label: string
  since: Date
  by: string
  now: Date
}) {
  return (
    <LookListFact label={label}>
      <LookWait since={since} now={now} />
      <span>
        <span className="whitespace-nowrap">{shown(since)}</span>, {by}
      </span>
    </LookListFact>
  )
}

// The whole row opens the page where it is decided.
function Review({
  project,
  phase,
  label,
}: Pick<WaitingReview, "project" | "phase"> & { label: string }) {
  return (
    <LookListAction label="Review">
      <Button asChild variant="secondary">
        <Link
          href={phasePath(project.id, phase.workbook)}
          className="stretched-link"
          aria-label={label}
        >
          Review
        </Link>
      </Button>
    </LookListAction>
  )
}

function PhasesBlock({
  reviews,
  now,
}: {
  reviews: WaitingReview[]
  now: Date
}) {
  return (
    <LookBlock title="Phases" count={reviews.length || undefined}>
      {reviews.length === 0 ? (
        <EmptyState
          size="inline"
          className="px-2 py-4"
          title="Nothing to review"
        />
      ) : (
        <LookList
          label="Phases"
          columns={{
            name: "Project",
            facts: ["Phase", "Target date", "Submitted"],
            action: "Review",
          }}
          template="minmax(0, 1.3fr) minmax(0, 1fr) 10.5rem 15rem 4.75rem"
        >
          {reviews.map(({ id, project, phase, isLate, targetDate, ...of }) => (
            <LookListRow
              key={id}
              opens
              name={<ProjectName project={project} />}
              facts={
                <>
                  <PhaseFact
                    phase={phase}
                    state={<LookState kind="phase" is="in_review" />}
                  >
                    {of.result && (
                      <span className="text-(--text-body)">{of.result}</span>
                    )}
                    {of.asksThesisOnly && (
                      <span className="text-(--text-body)">
                        For a thesis-only pass
                      </span>
                    )}
                  </PhaseFact>
                  <LookListFact label="Target date" says>
                    {targetDate && (
                      <span
                        className={
                          isLate
                            ? "look-ink-wrong whitespace-nowrap"
                            : "whitespace-nowrap"
                        }
                      >
                        {shownDay(targetDate)}
                        {isLate && <span className="sr-only"> (passed)</span>}
                      </span>
                    )}
                  </LookListFact>
                  <SinceFact
                    label="Submitted"
                    since={of.submittedAt}
                    by={of.submittedBy}
                    now={now}
                  />
                </>
              }
              action={
                <Review
                  project={project}
                  phase={phase}
                  label={`Review ${phaseTitle(phase)} of ${project.name}`}
                />
              }
            />
          ))}
        </LookList>
      )}
    </LookBlock>
  )
}

function ChangesBlock({
  changes,
  now,
}: {
  changes: WaitingChange[]
  now: Date
}) {
  return (
    <LookBlock title="Change requests" count={changes.length || undefined}>
      {changes.length === 0 ? (
        <LookNothing title="No change requests" />
      ) : (
        <LookList
          label="Change requests"
          columns={{
            name: "Project",
            facts: ["Phase", "What should change", "Asked"],
            action: "Review",
          }}
          template="minmax(0, 1.3fr) minmax(0, 1fr) minmax(0, 1.4fr) 15rem 4.75rem"
        >
          {changes.map(({ id, project, phase, ...change }) => (
            <LookListRow
              key={id}
              opens
              name={<ProjectName project={project} />}
              facts={
                <>
                  <PhaseFact
                    phase={phase}
                    state={<LookState kind="change" is="waiting" />}
                  />
                  <LookListFact label="What should change">
                    <Line typed className="line-clamp-3 text-(--text-body)">
                      {change.reason}
                    </Line>
                  </LookListFact>
                  <SinceFact
                    label="Asked"
                    since={change.askedAt}
                    by={change.askedBy}
                    now={now}
                  />
                </>
              }
              action={
                <Review
                  project={project}
                  phase={phase}
                  label={`Review the change to ${phaseTitle(phase)} of ${project.name}`}
                />
              }
            />
          ))}
        </LookList>
      )}
    </LookBlock>
  )
}

function MarksBlock({ marks, now }: { marks: WaitingMark[]; now: Date }) {
  return (
    <LookBlock title="Checked after a change" count={marks.length}>
      <LookList
        label="Checked after a change"
        columns={{
          name: "Project",
          facts: ["Phase", "What changed", "Answer", "Answered"],
          action: "Review",
        }}
        template="minmax(0, 1fr) minmax(0, 0.8fr) minmax(0, 1fr) minmax(0, 1fr) 15rem 4.75rem"
      >
        {marks.map(({ id, project, phase, changes, ...mark }) => (
          <LookListRow
            key={id}
            opens
            name={<ProjectName project={project} />}
            facts={
              <>
                <PhaseFact
                  phase={phase}
                  state={<LookState kind="mark" is="waiting" />}
                />
                <LookListFact label="What changed">
                  {changes.map(({ screen, field, label }) => (
                    <Line key={`${screen.toolId} ${field}`}>
                      {toolTitle(screen)}: {label}
                    </Line>
                  ))}
                </LookListFact>
                <LookListFact label="Answer">
                  <Line typed className="line-clamp-3 text-(--text-body)">
                    {mark.answer}
                  </Line>
                </LookListFact>
                <SinceFact
                  label="Answered"
                  since={mark.answeredAt}
                  by={mark.answeredBy}
                  now={now}
                />
              </>
            }
            action={
              <Review
                project={project}
                phase={phase}
                label={`Review what was checked in ${phaseTitle(phase)} of ${project.name}`}
              />
            }
          />
        ))}
      </LookList>
    </LookBlock>
  )
}

function DecidedBlock({ reviews }: { reviews: DecidedReview[] }) {
  return (
    <LookBlock title="Decided" count={reviews.length || undefined} isQuiet>
      {reviews.length === 0 ? (
        <LookNothing title="Nothing decided yet" />
      ) : (
        <LookList
          label="Decided"
          columns={{
            name: "Project",
            state: "Decision",
            facts: ["Phase", "Decided"],
          }}
          template="minmax(0, 1.3fr) minmax(0, 1fr) 7rem 10rem"
        >
          {reviews.map(({ id, project, phase, decision, decidedAt }) => (
            <LookListRow
              key={id}
              opens
              name={<ProjectName project={project} />}
              state={
                <LookListState label="Decision">
                  <DecisionState
                    projectId={project.id}
                    workbook={phase.workbook}
                    decision={decision}
                    isNewest={
                      reviews.find(
                        (each) =>
                          each.project.id === project.id &&
                          each.phase.workbook === phase.workbook
                      )?.id === id
                    }
                  />
                </LookListState>
              }
              facts={
                <>
                  <LookListFact label="Phase">
                    <span>
                      <Link
                        href={phasePath(project.id, phase.workbook)}
                        className="stretched-link"
                      >
                        {phaseTitle(phase)}
                      </Link>
                      , {phase.gate}
                    </span>
                  </LookListFact>
                  <LookListFact label="Decided">
                    <span className="whitespace-nowrap">
                      {shown(decidedAt)}
                    </span>
                  </LookListFact>
                </>
              }
            />
          ))}
        </LookList>
      )}
    </LookBlock>
  )
}

// What waits for a supervisor, each kind on its own and the longest wait first, then what
// they decided last.
export function PhasesToReview({
  reviews: { waiting, changes, marks, plans, theses, decided },
  now,
}: {
  reviews: Reviews
  now: Date
}) {
  return (
    <>
      <PhasesBlock reviews={waiting} now={now} />
      <ChangesBlock changes={changes} now={now} />
      {marks.length > 0 && <MarksBlock marks={marks} now={now} />}
      {plans.length > 0 && <WaitingPlansBox plans={plans} now={now} />}
      {theses.length > 0 && <WaitingThesesBox theses={theses} now={now} />}
      <DecidedBlock reviews={decided} />
    </>
  )
}
