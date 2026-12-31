import { shownDay } from "@imhogen/engine/fields/shown-day"
import Link from "next/link"

import { EmptyState } from "@imhogen/ui/components/empty-state"
import { LookBlock } from "@/components/look/block"
import { LookDetail, LookDetails } from "@/components/look/details"
import {
  LookList,
  LookListFact,
  LookListName,
  LookListRow,
  LookListState,
} from "@/components/look/list"
import { StateRing } from "@/components/look/state"
import { ClearSearch } from "@/components/vouchers/clear-search"
import {
  averageText,
  feedbackPartNames,
  feedbackRoleNames,
  firstWords,
  receivedFeedbackPath,
} from "@/lib/app-feedback"
import { dayOf } from "@/lib/project-calendar"
import { wordOf } from "@/lib/states"
import type { ListedFeedback } from "@/lib/app-feedback"

// What IMHOGEN's staff received, as the filters narrow it: how much, how it rates Academy
// on average, and the newest of it.
export function ReceivedFeedback({
  count,
  sum,
  rows,
  isNarrowed,
}: {
  count: number
  sum: number
  rows: readonly ListedFeedback[]
  isNarrowed: boolean
}) {
  return (
    <>
      <LookDetails className="look-figures px-2">
        <LookDetail label="Received">{count}</LookDetail>
        <LookDetail label="Average rating">
          {averageText({ sum, count })}
        </LookDetail>
      </LookDetails>
      <LookBlock
        title="Feedback"
        end={
          rows.length < count && (
            <span className="look-block-note">
              Newest {rows.length} of {count}
            </span>
          )
        }
      >
        {rows.length === 0 ? (
          <EmptyState
            size="inline"
            className="flex-wrap px-2 py-3"
            drawing={isNarrowed ? "bracket" : "flange"}
            title={isNarrowed ? "No feedback matches" : "No feedback yet"}
            action={isNarrowed ? <ClearSearch /> : undefined}
          />
        ) : (
          <LookList
            label="Feedback"
            hasHead
            columns={{
              name: "Feedback",
              facts: ["Rating", "Role", "Part", "Day"],
              state: "State",
            }}
            template="minmax(12rem, 1fr) max-content max-content max-content max-content 6rem"
            className="look-list-signs"
          >
            {rows.map(({ id, text, rating, role, part, sentAt, state }) => (
              <LookListRow
                key={id}
                opens
                name={
                  <LookListName
                    label="Feedback"
                    lead={<StateRing kind="app_feedback" is={state} />}
                  >
                    <Link
                      href={receivedFeedbackPath(id)}
                      className="look-list-title stretched-link"
                    >
                      {firstWords(text)}
                    </Link>
                  </LookListName>
                }
                state={
                  <LookListState label="State">
                    <span>{wordOf("app_feedback", state)}</span>
                  </LookListState>
                }
                facts={
                  <>
                    <LookListFact label="Rating" says>
                      <span className="tabular-nums">{rating}</span>
                    </LookListFact>
                    <LookListFact label="Role">
                      {feedbackRoleNames[role]}
                    </LookListFact>
                    <LookListFact label="Part">
                      {feedbackPartNames[part]}
                    </LookListFact>
                    <LookListFact label="Day">
                      <span className="whitespace-nowrap tabular-nums">
                        {shownDay(dayOf(sentAt))}
                      </span>
                    </LookListFact>
                  </>
                }
              />
            ))}
          </LookList>
        )}
      </LookBlock>
    </>
  )
}
