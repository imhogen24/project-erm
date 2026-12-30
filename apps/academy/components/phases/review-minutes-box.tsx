import { shownDay } from "@imhogen/engine/fields/shown-day"

import { LookBlock } from "@/components/look/block"
import {
  LookList,
  LookListFact,
  LookListName,
  LookListRow,
  LookListState,
  LookListText,
} from "@/components/look/list"
import { StateRing } from "@/components/look/state"
import { Line, LineLink } from "@/components/table-line"
import type { ReviewMinutesCheck } from "@/lib/minutes/review-minutes"
import { REVIEW_MINUTES_ID } from "@/lib/phase-page"
import { phasePath } from "@/lib/project-paths"
import type { Phase } from "@/lib/project-routes"
import { wordOf } from "@/lib/states"

// Shown on a phase's page after Checks while the workspace requires finished review
// minutes, or on an approved phase if it required them at approval.
export function ReviewMinutesBox({
  projectId,
  workbook,
  reviewMinutes,
}: {
  projectId: string
  workbook: Phase["workbook"]
  reviewMinutes: ReviewMinutesCheck
}) {
  const { neededName, found, isReady, problems } = reviewMinutes
  const is = isReady ? "ready" : "missing"

  return (
    <LookBlock id={REVIEW_MINUTES_ID} title="Review minutes">
      <LookList
        label="Review minutes"
        columns={{
          name: "Found",
          state: "Result",
          facts: ["Needed"],
          texts: ["What is missing"],
        }}
        template="minmax(0, 1fr) minmax(0, 1fr) max-content"
        className="look-list-signs"
      >
        <LookListRow
          name={
            <LookListName
              label="Found"
              lead={<StateRing kind="minutes" is={is} />}
            >
              <span className="look-list-title">
                {found ? (
                  <LineLink
                    typed
                    isLined
                    href={`${phasePath(projectId, workbook)}?minutes=${found.id}`}
                  >
                    {found.date
                      ? `${found.title}, ${shownDay(found.date)}`
                      : found.title}
                  </LineLink>
                ) : (
                  "None yet"
                )}
              </span>
            </LookListName>
          }
          state={
            <LookListState label="Result">
              <span>{wordOf("minutes", is)}</span>
            </LookListState>
          }
          facts={
            <LookListFact label="Needed" says>
              <span>{neededName}</span>
            </LookListFact>
          }
          texts={
            problems.length > 0 && (
              // A problem may name the minutes by the title a person typed.
              <LookListText label="What is missing">
                {problems.map((problem) => (
                  <Line key={problem} typed className="look-ink-full block">
                    {problem}
                  </Line>
                ))}
              </LookListText>
            )
          }
        />
      </LookList>
    </LookBlock>
  )
}
