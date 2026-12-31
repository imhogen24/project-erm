import { shownDay } from "@imhogen/engine/fields/shown-day"
import type { ReactNode } from "react"

import { ChangeButton } from "@/components/app-feedback/change-button"
import { PublishQuote } from "@/components/app-feedback/publish-quote"
import { HistoryBox } from "@/components/finance/history-box"
import { LookBlock } from "@/components/look/block"
import { LookDetail, LookDetails } from "@/components/look/details"
import {
  feedbackPartNames,
  feedbackRoleNames,
  screenshotPath,
} from "@/lib/app-feedback"
import { dayOf } from "@/lib/project-calendar"
import type { FeedbackLine, OpenedFeedback } from "@/lib/app-feedback"

const lineTexts: Record<FeedbackLine["action"], string> = {
  sent: "Sent",
  quote_allowed: "Permission given",
  quote_taken_back: "Permission taken back",
  reviewed: "Reviewed",
  published: "Published",
  taken_off: "Taken off",
}

const lineText = ({ action, quote }: FeedbackLine) =>
  quote === null ? lineTexts[action] : `${lineTexts[action]}: “${quote}”`

// What staff can do with it now. At most one is the main button.
export function FeedbackButtons({ feedback }: { feedback: OpenedFeedback }) {
  const { id, state, worksWell, quote } = feedback
  const isNew = state === "new"

  const mayPublish =
    quote?.allowed && quote.words === undefined && quote.whyNot === undefined

  return (
    <>
      {quote?.words !== undefined && (
        <ChangeButton key="off" feedbackId={id} change="take_off" />
      )}
      {mayPublish && (
        <PublishQuote
          key="publish"
          feedbackId={id}
          worksWell={worksWell}
          beside={quote.beside}
          variant={isNew ? "secondary" : "default"}
        />
      )}
      {isNew && (
        <ChangeButton
          key="review"
          feedbackId={id}
          change="review"
          variant="default"
        />
      )}
    </>
  )
}

const Words = ({ children }: { children: ReactNode }) => (
  <p className="look-words whitespace-pre-line">{children}</p>
)

// One piece of feedback as IMHOGEN's staff read it.
export function OpenedFeedbackParts({
  feedback,
}: {
  feedback: OpenedFeedback
}) {
  const { writer, project, group, phase, screenshot, quote } = feedback

  return (
    <div className="look-overview">
      <div className="look-columns">
        <div className="look-page">
          {feedback.worksWell && (
            <LookBlock title="What works well">
              <Words>{feedback.worksWell}</Words>
            </LookBlock>
          )}
          {feedback.toImprove && (
            <LookBlock title="What needs to improve">
              <Words>{feedback.toImprove}</Words>
            </LookBlock>
          )}
          {screenshot && (
            <LookBlock title="Screenshot">
              <p className="look-words">
                <a
                  href={screenshotPath(feedback.id)}
                  target="_blank"
                  rel="noopener"
                  className="look-text-link [overflow-wrap:anywhere] whitespace-normal!"
                >
                  {screenshot}
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
              </p>
            </LookBlock>
          )}
          <HistoryBox
            lines={feedback.history.map((line) => ({
              id: line.id,
              day: shownDay(dayOf(line.createdAt)),
              who: line.who,
              what: lineText(line),
            }))}
          />
        </div>
        <div className="look-page">
          <LookBlock title="Details">
            <LookDetails>
              <LookDetail label="Writer">{writer.name}</LookDetail>
              <LookDetail label="Email">
                <a
                  href={`mailto:${writer.email}`}
                  className="look-text-link [overflow-wrap:anywhere] whitespace-normal!"
                >
                  {writer.email}
                </a>
              </LookDetail>
              <LookDetail label="Role">
                {feedbackRoleNames[feedback.role]}
              </LookDetail>
              {project && (
                <LookDetail label="Project">
                  {project.title},{" "}
                  <span className="whitespace-nowrap">{project.code}</span>
                </LookDetail>
              )}
              {group && (
                <LookDetail label="Department or association">
                  {group}
                </LookDetail>
              )}
              <LookDetail label="Part">
                {feedbackPartNames[feedback.part]}
              </LookDetail>
              {phase && <LookDetail label="Phase">{phase}</LookDetail>}
              <LookDetail label="Day">
                {shownDay(dayOf(feedback.sentAt))}
              </LookDetail>
            </LookDetails>
          </LookBlock>
          {quote && (
            <LookBlock title="Quote">
              <LookDetails>
                <LookDetail label="The writer's permission" isWide>
                  {quote.allowed ? "Given" : "Not given"}
                </LookDetail>
                {quote.words !== undefined && (
                  <>
                    <LookDetail label="On the website" isWide>
                      “{quote.words}”
                    </LookDetail>
                    <LookDetail label="Beside it" isWide>
                      {quote.beside}
                    </LookDetail>
                  </>
                )}
              </LookDetails>
              {quote.whyNot !== undefined && <Words>{quote.whyNot}</Words>}
            </LookBlock>
          )}
        </div>
      </div>
    </div>
  )
}
