import { shownDay } from "@imhogen/engine/fields/shown-day"

import {
  LookCell,
  LookEntry,
  LookGroup,
  LookLine,
  LookRows,
} from "@/components/look/rows"
import { LookMark } from "@/components/look/mark"
import { Line, LineLink } from "@/components/table-line"
import type { ReviewMinutesCheck } from "@/lib/minutes/review-minutes"
import { REVIEW_MINUTES_ID } from "@/lib/phase-page"
import { phasePath } from "@/lib/project-paths"
import type { Phase } from "@/lib/project-routes"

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

  return (
    <LookGroup id={REVIEW_MINUTES_ID} title="Review minutes">
      <LookRows
        label="Review minutes"
        columns={["Needed", "Found", "Result", "What is missing"]}
      >
        <LookEntry mark={<LookMark is={isReady ? "done" : "failed"} />}>
          <LookLine>
            <LookCell label="Needed" showsLabel>
              <span>{neededName}</span>
            </LookCell>
          </LookLine>
          <LookCell part="name" label="Found">
            <span className="look-entry-name">
              {found ? (
                <LineLink
                  typed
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
          </LookCell>
          <LookCell part="state" label="Result">
            <span className={isReady ? undefined : "text-destructive"}>
              {isReady ? "Ready" : "Missing"}
            </span>
          </LookCell>
          <LookCell
            part="text"
            label="What is missing"
            className={problems.length === 0 ? "look-said" : undefined}
          >
            {problems.length === 0 ? (
              <span>-</span>
            ) : (
              // A problem may name the minutes by the title a person typed.
              problems.map((problem) => (
                <Line key={problem} typed className="block text-foreground">
                  {problem}
                </Line>
              ))
            )}
          </LookCell>
        </LookEntry>
      </LookRows>
    </LookGroup>
  )
}
