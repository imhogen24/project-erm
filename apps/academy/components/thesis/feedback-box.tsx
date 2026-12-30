import { shownDay } from "@imhogen/engine/fields/shown-day"

import { cn } from "@imhogen/ui/lib/utils"
import { LookMark } from "@/components/look/mark"
import { LookBlock, LookNothing } from "@/components/look/block"
import {
  LookList,
  LookListAction,
  LookListFact,
  LookListName,
  LookListRow,
  LookListState,
  LookListText,
} from "@/components/look/list"
import { LookDetail, LookDetails } from "@/components/look/details"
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
  return (
    <LookListText label="Resolution" says>
      {askedAgain && (
        <>
          <span className="block text-destructive">Asked again</span>
          <SaidLines said={askedAgain} />
        </>
      )}
      {answer && <SaidLines said={answer} />}
    </LookListText>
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
    <LookListAction label="Decision">
      {mayAnswer ? (
        <AnswerFeedback
          {...of}
          focusAfter={nextOf(answerButtonId, (each) =>
            isUnanswered(each.status)
          )}
        />
      ) : (
        maySettle && (
          <>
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
          </>
        )
      )}
    </LookListAction>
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
    <LookBlock
      id={FEEDBACK_ID}
      title="Defence feedback"
      count={points.length || undefined}
      foot={
        may.decide && (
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
        )
      }
    >
      {points.length === 0 ? (
        <LookNothing title="No feedback yet" />
      ) : (
        <LookList
          label="Defence feedback"
          columns={{
            name: "Comment",
            state: "Status",
            facts: [
              "Feedback ID",
              "Logged",
              "Chapters",
              "Owner",
              "Target close",
            ],
            action: hasButtons ? "Decision" : undefined,
            texts: ["Resolution"],
          }}
          template={`minmax(0, 1fr) max-content max-content minmax(0, 7rem) minmax(0, 6rem) max-content max-content${hasButtons ? " max-content" : ""}`}
          className="look-list-signs"
        >
          {points.map((point) => (
            // A line in the bell opens the page here.
            <LookListRow
              key={point.id}
              id={feedbackRowId(point.id)}
              name={
                <LookListName
                  label="Comment"
                  lead={
                    <LookMark
                      is={point.status === "closed" ? "done" : "open"}
                    />
                  }
                >
                  <Line typed className="look-list-title">
                    {point.comment}
                  </Line>
                  <span>{feedbackSourceNames[point.saidBy]}</span>
                </LookListName>
              }
              state={
                <LookListState label="Status">
                  <span
                    className={
                      point.status === "closed" ? undefined : "text-foreground"
                    }
                  >
                    {feedbackStatusNames[point.status]}
                  </span>
                  {point.closedAt && (
                    <span className="whitespace-nowrap">
                      {shown(point.closedAt)}
                    </span>
                  )}
                </LookListState>
              }
              facts={
                <>
                  <LookListFact
                    label="Feedback ID"
                    className="whitespace-nowrap tabular-nums"
                  >
                    <span>{point.code}</span>
                  </LookListFact>
                  <LookListFact label="Logged" says>
                    <span className="whitespace-nowrap">
                      {shown(point.loggedAt)}
                    </span>
                  </LookListFact>
                  <LookListFact label="Chapters" says>
                    <span>{point.chapters.join(", ")}</span>
                  </LookListFact>
                  <LookListFact label="Owner" says>
                    <span
                      title={point.owners
                        .map((role) => roleNames[role])
                        .join(", ")}
                    >
                      {point.owners.join(", ")}
                    </span>
                  </LookListFact>
                  <LookListFact label="Target close" says>
                    <span
                      className={cn(
                        "whitespace-nowrap",
                        point.isLate && "text-destructive"
                      )}
                    >
                      {point.targetDate ? shownDay(point.targetDate) : "-"}
                      {point.isLate && " (passed)"}
                    </span>
                  </LookListFact>
                </>
              }
              texts={<ResolutionCell point={point} />}
              action={
                hasButtons && (
                  <DecisionCell
                    projectId={projectId}
                    point={point}
                    points={points}
                    may={may}
                  />
                )
              }
            />
          ))}
        </LookList>
      )}
    </LookBlock>
  )
}

export function FeedbackTotalsBox({
  totals: { open, closed, points },
}: {
  totals: { open: number; closed: number; points: number }
}) {
  return (
    <LookBlock title="Feedback totals" isTitleHidden>
      <LookDetails className="look-figures px-2">
        <LookDetail label="Open">{open}</LookDetail>
        <LookDetail label="Closed">{ofAll(closed, points)}</LookDetail>
      </LookDetails>
    </LookBlock>
  )
}
