import { shownDay } from "@imhogen/engine/fields/shown-day"

import { ChangeButton } from "@/components/app-feedback/change-button"
import { LookBlock } from "@/components/look/block"
import {
  LookList,
  LookListAction,
  LookListFact,
  LookListName,
  LookListRow,
  LookListState,
  LookListText,
} from "@/components/look/list"
import { LookState } from "@/components/look/state"
import {
  feedbackPartNames,
  ratingText,
  screenshotPath,
} from "@/lib/app-feedback"
import { dayOf } from "@/lib/project-calendar"
import type { OwnFeedback } from "@/lib/app-feedback"

// What this person sent, the newest first. Nothing is there for somebody who sent nothing.
// Without `quote` on the rows, which is while quotes are off, nothing speaks of one.
export function OwnFeedbackBox({
  feedback,
}: {
  feedback: readonly OwnFeedback[]
}) {
  if (feedback.length === 0) {
    return null
  }

  const hasQuotes = feedback.some(({ quote }) => quote)

  return (
    <LookBlock title="Your feedback" count={feedback.length}>
      <LookList
        label="Your feedback"
        columns={{
          name: "Rating",
          facts: ["Day", "Part", "Screenshot"],
          texts: [
            "What works well",
            "What needs to improve",
            ...(hasQuotes ? ["On the website"] : []),
          ],
          ...(hasQuotes && { state: "Quote", action: "Change" }),
        }}
        template={
          hasQuotes
            ? "minmax(11rem, 1.2fr) max-content minmax(8rem, 1fr) minmax(6rem, 0.8fr) max-content max-content"
            : "minmax(11rem, 1.2fr) max-content minmax(8rem, 1fr) minmax(6rem, 0.8fr)"
        }
      >
        {feedback.map((each) => {
          const nameId = `feedback-${each.id}`

          return (
            <LookListRow
              key={each.id}
              name={
                <LookListName label="Rating">
                  <span id={nameId} className="look-list-title">
                    {ratingText(each.rating)}
                  </span>
                </LookListName>
              }
              state={
                each.quote && (
                  <LookListState label="Quote" isLong>
                    <LookState kind="quote" is={each.quote.state} />
                  </LookListState>
                )
              }
              facts={
                <>
                  <LookListFact label="Day">
                    <span className="whitespace-nowrap tabular-nums">
                      {shownDay(dayOf(each.sentAt))}
                    </span>
                  </LookListFact>
                  <LookListFact label="Part">
                    {[feedbackPartNames[each.part], each.phase]
                      .filter(Boolean)
                      .join(", ")}
                  </LookListFact>
                  <LookListFact label="Screenshot">
                    {each.screenshot && (
                      <a
                        href={screenshotPath(each.id)}
                        target="_blank"
                        rel="noopener"
                        className="look-text-link [overflow-wrap:anywhere] whitespace-normal!"
                      >
                        {each.screenshot}
                        <span className="sr-only"> (opens in a new tab)</span>
                      </a>
                    )}
                  </LookListFact>
                </>
              }
              texts={
                <>
                  <LookListText label="What works well" says>
                    {each.worksWell ? (
                      <span className="whitespace-pre-line">
                        {each.worksWell}
                      </span>
                    ) : null}
                  </LookListText>
                  <LookListText label="What needs to improve" says>
                    {each.toImprove ? (
                      <span className="whitespace-pre-line">
                        {each.toImprove}
                      </span>
                    ) : null}
                  </LookListText>
                  {hasQuotes && (
                    <LookListText label="On the website" says>
                      {each.quote?.words && `“${each.quote.words}”`}
                    </LookListText>
                  )}
                </>
              }
              action={
                each.quote && (
                  <LookListAction label="Change">
                    {(each.quote.state !== "none" || each.quote.mayAllow) && (
                      <ChangeButton
                        feedbackId={each.id}
                        change={
                          each.quote.state === "none" ? "allow" : "take_back"
                        }
                        describedBy={nameId}
                      />
                    )}
                  </LookListAction>
                )
              }
            />
          )
        })}
      </LookList>
    </LookBlock>
  )
}
