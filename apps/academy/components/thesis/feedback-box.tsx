import { shownDay } from "@imhogen/engine/fields/shown-day"

import { EmptyState } from "@imhogen/ui/components/empty-state"
import { cn } from "@imhogen/ui/lib/utils"
import { LookMark } from "@/components/look/mark"
import {
  LookCell,
  LookEntry,
  LookGroup,
  LookLine,
  LookRows,
} from "@/components/look/rows"
import { LookTotals } from "@/components/look/totals"
import { Line } from "@/components/table-line"
import {
  AnswerFeedback,
  AskFeedbackAgain,
  CloseFeedback,
} from "@/components/thesis/feedback-buttons"
import { LogFeedback } from "@/components/thesis/log-feedback"
import { dayOf } from "@/lib/project-calendar"
import { feedbackRowId } from "@/lib/project-paths"
import { roleNames } from "@/lib/role-names"
import { numberedName, type ListedChapter } from "@/lib/thesis"
import {
  feedbackSourceNames,
  feedbackStatusNames,
  isUnanswered,
} from "@/lib/thesis-feedback"
import { answerButtonId, closeButtonId, FEEDBACK_ID } from "@/lib/thesis-page"
import { ofAll } from "@/lib/thesis-review"
import type { ShownPoint } from "@/lib/thesis-shown"

const shown = (time: Date) => shownDay(dayOf(time))

const SaidLines = ({
  said: { text, by, at },
}: {
  said: NonNullable<ShownPoint["answer"]>
}) => (
  <span className="block">
    <Line typed className="text-foreground">
      {text}
    </Line>{" "}
    <span>
      {shown(at)}, by {by}
    </span>
  </span>
)

// The supervisor's words when they asked again stand over the answer they were about.
function ResolutionCell({
  point: { answer, askedAgain },
}: {
  point: ShownPoint
}) {
  const isSaid = askedAgain !== undefined || answer !== undefined

  return (
    <LookCell
      part="text"
      label="Resolution"
      showsLabel={isSaid}
      className={isSaid ? undefined : "look-said"}
    >
      {askedAgain && (
        <>
          <span className="block text-destructive">Asked again</span>
          <SaidLines said={askedAgain} />
        </>
      )}
      {answer && <SaidLines said={answer} />}
      {!isSaid && <span>-</span>}
    </LookCell>
  )
}

type May = { hand: boolean; decide: boolean }

function DecisionCell({
  projectId,
  point,
  points,
  may,
}: {
  projectId: string
  point: ShownPoint
  points: readonly ShownPoint[]
  may: May
}) {
  const { id, code, status, answer } = point
  const of = { projectId, feedbackId: id, code }

  // The same button of the next point that has one, or the box.
  const nextOf = (
    buttonId: (id: string) => string,
    has: (each: ShownPoint) => boolean
  ) => [
    ...points
      .filter((each) => each.id !== id && has(each))
      .map((each) => buttonId(each.id)),
    FEEDBACK_ID,
  ]

  const mayAnswer = may.hand && isUnanswered(status)
  const maySettle = may.decide && status !== "closed"

  return (
    <LookCell
      part="act"
      label="Decision"
      className={cn("look-entry-act", !mayAnswer && !maySettle && "look-said")}
    >
      {mayAnswer ? (
        <AnswerFeedback
          {...of}
          focusAfter={nextOf(answerButtonId, (each) =>
            isUnanswered(each.status)
          )}
        />
      ) : maySettle ? (
        <div className="flex flex-wrap gap-2">
          <CloseFeedback
            {...of}
            focusAfter={nextOf(
              closeButtonId,
              (each) => each.status !== "closed"
            )}
          />
          {status === "answered" && answer && (
            <AskFeedbackAgain
              {...of}
              answeredAt={answer.at}
              focusAfter={[closeButtonId(id), FEEDBACK_ID]}
            />
          )}
        </div>
      ) : (
        <span>-</span>
      )}
    </LookCell>
  )
}

// What was said about the thesis and what the team answered, those that are not closed
// first. The last column is there only for whoever has a button in it.
export function FeedbackBox({
  projectId,
  points,
  chapters,
  today,
  may,
}: {
  projectId: string
  points: readonly ShownPoint[]
  chapters: readonly ListedChapter[]
  today: string
  may: May
}) {
  const hasButtons = points.some(
    ({ status }) =>
      (may.hand && isUnanswered(status)) || (may.decide && status !== "closed")
  )

  return (
    // Takes the focus once the last button is gone.
    <LookGroup
      id={FEEDBACK_ID}
      title="Defence feedback"
      count={points.length || undefined}
    >
      {points.length === 0 ? (
        <EmptyState size="inline" className="p-4" title="No feedback yet" />
      ) : (
        <LookRows
          label="Defence feedback"
          columns={[
            "Feedback ID",
            "Comment",
            "Resolution",
            "Status",
            "Logged",
            "Chapters",
            "Owner",
            "Target close",
            ...(hasButtons ? ["Decision"] : []),
          ]}
          className="look-coded"
        >
          {points.map((point) => (
            // A line in the bell opens the page here.
            <LookEntry
              key={point.id}
              id={feedbackRowId(point.id)}
              className="look-point"
              mark={
                <LookMark is={point.status === "closed" ? "done" : "open"} />
              }
            >
              <LookCell part="code" label="Feedback ID">
                {point.code}
              </LookCell>
              <LookCell part="name" label="Comment">
                <Line typed className="look-entry-name block">
                  {point.comment}
                </Line>
                <span className="block">
                  {feedbackSourceNames[point.saidBy]}
                </span>
              </LookCell>
              <ResolutionCell point={point} />
              <LookCell part="state" label="Status">
                <span
                  className={
                    point.status === "closed" ? undefined : "text-foreground"
                  }
                >
                  {feedbackStatusNames[point.status]}
                </span>
                {point.closedAt && (
                  <span className="block whitespace-nowrap">
                    {shown(point.closedAt)}
                  </span>
                )}
              </LookCell>
              <LookLine>
                <LookCell label="Logged" showsLabel>
                  <span className="whitespace-nowrap">
                    {shown(point.loggedAt)}
                  </span>
                </LookCell>
                <LookCell label="Chapters" showsLabel>
                  <span>{point.chapters.join(", ")}</span>
                </LookCell>
                <LookCell label="Owner" showsLabel>
                  <span
                    title={point.owners
                      .map((role) => roleNames[role])
                      .join(", ")}
                  >
                    {point.owners.join(", ")}
                  </span>
                </LookCell>
                <LookCell label="Target close" showsLabel>
                  <span
                    className={cn(
                      "whitespace-nowrap",
                      point.isLate && "text-destructive"
                    )}
                  >
                    {point.targetDate ? shownDay(point.targetDate) : "-"}
                    {point.isLate && " (passed)"}
                  </span>
                </LookCell>
              </LookLine>
              {hasButtons && (
                <DecisionCell
                  projectId={projectId}
                  point={point}
                  points={points}
                  may={may}
                />
              )}
            </LookEntry>
          ))}
        </LookRows>
      )}
      {may.decide && (
        <div className="px-2 pt-3">
          <LogFeedback
            projectId={projectId}
            chapters={chapters.flatMap((chapter) =>
              chapter.leftOut === undefined
                ? [
                    {
                      toolId: chapter.toolId,
                      id: chapter.id,
                      name: numberedName(chapter),
                    },
                  ]
                : []
            )}
            today={today}
          />
        </div>
      )}
    </LookGroup>
  )
}

export function FeedbackTotalsBox({
  totals: { open, closed, points },
}: {
  totals: { open: number; closed: number; points: number }
}) {
  return (
    <LookTotals
      title="Feedback totals"
      items={[
        ["Open", `${open}`],
        ["Closed", ofAll(closed, points)],
      ]}
    />
  )
}
