import { shownDay } from "@imhogen/engine/fields/shown-day"

import { EmptyState } from "@imhogen/ui/components/empty-state"
import {
  DataCell,
  DataRow,
  DataTable,
  FieldGrid,
  FieldItem,
  TableBox,
} from "@imhogen/ui/components/sheet-table"
import { widthsOf } from "@imhogen/ui/lib/column-widths"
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

// A text that breaks anywhere gives its column no width of its own, and these two columns
// share the table with seven others.
const WIDE = "@xl:min-w-48"

const SaidLines = ({
  said: { text, by, at },
}: {
  said: NonNullable<ShownPoint["answer"]>
}) => (
  <>
    <Line typed className={WIDE}>
      {text}
    </Line>
    <Line quiet>
      {shown(at)}, by {by}
    </Line>
  </>
)

// The supervisor's words when they asked again stand over the answer they were about.
function ResolutionCell({
  point: { answer, askedAgain },
}: {
  point: ShownPoint
}) {
  return (
    <DataCell label="Resolution">
      {askedAgain && (
        <>
          <Line className="text-destructive">Asked again</Line>
          <SaidLines said={askedAgain} />
        </>
      )}
      {answer ? <SaidLines said={answer} /> : <Line>-</Line>}
    </DataCell>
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

  return (
    <DataCell label="Decision">
      {may.hand && isUnanswered(status) ? (
        <AnswerFeedback
          {...of}
          focusAfter={nextOf(answerButtonId, (each) =>
            isUnanswered(each.status)
          )}
        />
      ) : may.decide && status !== "closed" ? (
        <div className="flex flex-wrap gap-2 @xl:flex-col">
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
        <Line>-</Line>
      )}
    </DataCell>
  )
}

// What was said about the thesis and what the team answered, those that are not closed
// first. The last column is there only for whoever has a button in it. It stays in view
// over the others, so what they decide on comes first: on a laptop the comment, the
// answer and the status are beside the buttons, and the rest is a scroll away.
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
    <div id={FEEDBACK_ID} tabIndex={-1} className="outline-none">
      <TableBox title="Defence feedback">
        {points.length === 0 ? (
          <EmptyState size="inline" className="p-4" title="No feedback yet" />
        ) : (
          <DataTable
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
            widths={widthsOf([
              "short",
              "long",
              "long",
              "standard",
              "short",
              "short",
              "short",
              "short",
              ...(hasButtons ? (["short"] as const) : []),
            ])}
            keepsLast={hasButtons}
          >
            {points.map((point) => (
              <DataRow key={point.id}>
                <DataCell label="Feedback ID">
                  {/* A line in the bell opens the page here. */}
                  <span
                    id={feedbackRowId(point.id)}
                    className="whitespace-nowrap"
                  >
                    {point.code}
                  </span>
                </DataCell>
                <DataCell label="Comment">
                  <Line typed className={WIDE}>
                    {point.comment}
                  </Line>
                  <Line quiet>{feedbackSourceNames[point.saidBy]}</Line>
                </DataCell>
                <ResolutionCell point={point} />
                <DataCell label="Status">
                  <span
                    className="status-chip w-fit whitespace-nowrap"
                    data-open={point.status !== "closed"}
                  >
                    {feedbackStatusNames[point.status]}
                  </span>
                  {point.closedAt && (
                    <Line quiet className="whitespace-nowrap">
                      {shown(point.closedAt)}
                    </Line>
                  )}
                </DataCell>
                <DataCell label="Logged">
                  <Line className="whitespace-nowrap">
                    {shown(point.loggedAt)}
                  </Line>
                </DataCell>
                <DataCell label="Chapters">
                  <Line>{point.chapters.join(", ")}</Line>
                </DataCell>
                <DataCell label="Owner">
                  <span
                    className="w-fit"
                    title={point.owners
                      .map((role) => roleNames[role])
                      .join(", ")}
                  >
                    {point.owners.join(", ")}
                  </span>
                </DataCell>
                <DataCell label="Target close">
                  <Line
                    className={
                      point.isLate
                        ? "whitespace-nowrap text-destructive"
                        : "whitespace-nowrap"
                    }
                  >
                    {point.targetDate ? shownDay(point.targetDate) : "-"}
                    {point.isLate && <span className="sr-only"> (passed)</span>}
                  </Line>
                </DataCell>
                {hasButtons && (
                  <DecisionCell
                    projectId={projectId}
                    point={point}
                    points={points}
                    may={may}
                  />
                )}
              </DataRow>
            ))}
          </DataTable>
        )}
        {may.decide && (
          <div className="border-t border-foreground/20 p-4">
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
      </TableBox>
    </div>
  )
}

export function FeedbackTotalsBox({
  totals: { open, closed, points },
}: {
  totals: { open: number; closed: number; points: number }
}) {
  return (
    <TableBox title="Feedback totals">
      <FieldGrid>
        <FieldItem label="Open">
          <span>{open}</span>
        </FieldItem>
        <FieldItem label="Closed">
          <span>{ofAll(closed, points)}</span>
        </FieldItem>
      </FieldGrid>
    </TableBox>
  )
}
