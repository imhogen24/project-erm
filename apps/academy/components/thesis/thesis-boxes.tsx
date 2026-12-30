import { shownDay } from "@imhogen/engine/fields/shown-day"
import Link from "next/link"

import {
  LookCell,
  LookEntry,
  LookGroup,
  LookLine,
  LookRows,
} from "@/components/look/rows"
import { Line } from "@/components/table-line"
import { LookMark } from "@/components/look/mark"
import { LookRing } from "@/components/look/ring"
import { LookTotals } from "@/components/look/totals"
import { ReviewChip } from "@/components/thesis/review-chip"
import { dayOf } from "@/lib/project-calendar"
import { toolPath } from "@/lib/project-paths"
import { phaseTitle } from "@/lib/project-routes"
import { roleNames } from "@/lib/role-names"
import { numberedName, type ListedChapter } from "@/lib/thesis"
import { chapterStatusNames, ofAll } from "@/lib/thesis-review"
import type { ShownReview } from "@/lib/thesis-shown"

type ReviewedRow = ListedChapter & { reviewed: ShownReview }

// "P2 Concepts, version 1", or why nothing of the phase is approved.
const workText = ({
  phase,
  isSkipped,
  version,
}: ListedChapter["work"][number]) =>
  version !== undefined
    ? `${phaseTitle(phase)}, version ${version}`
    : `${phaseTitle(phase)}: ${isSkipped ? "Skipped" : "Not approved yet"}`

// One fixed row for each chapter. One that is left out stays in the list, with why, and
// is no link.
export function ChaptersBox({
  projectId,
  chapters,
}: {
  projectId: string
  chapters: readonly ReviewedRow[]
}) {
  return (
    <LookGroup title="Chapters" count={chapters.length}>
      <LookRows
        label="Chapters"
        columns={[
          "Ch ID",
          "Chapter",
          "Must hold",
          "Approved work",
          "Owner",
          "Status",
          "Supervisor review",
          "Pages",
        ]}
        className="look-coded"
      >
        {chapters.map((chapter) => {
          const { status } = chapter.reviewed
          const isOut = chapter.leftOut !== undefined

          return (
            <LookEntry
              key={chapter.toolId}
              mark={
                isOut ? (
                  <LookRing part={0} isSkipped />
                ) : (
                  <LookMark is={status === "ready" ? "done" : "open"} />
                )
              }
              isQuiet={isOut}
              className="look-chapter"
            >
              <LookCell part="code" label="Ch ID">
                {chapter.id}
              </LookCell>
              <LookCell part="name" label="Chapter">
                {isOut ? (
                  <span className="look-entry-name">{chapter.name}</span>
                ) : (
                  <Link
                    href={toolPath(projectId, chapter.toolId)}
                    className="look-entry-name stretched-link"
                  >
                    {numberedName(chapter)}
                  </Link>
                )}
              </LookCell>
              <LookCell part="text" label="Must hold">
                <Line>{chapter.mustHold}</Line>
              </LookCell>
              <LookCell
                part="text"
                label="Approved work"
                showsLabel
                className={chapter.work.length === 0 ? "look-said" : undefined}
              >
                <span>
                  {chapter.work.length === 0
                    ? "-"
                    : chapter.work.map(workText).join("; ")}
                </span>
              </LookCell>
              <LookLine>
                <LookCell label="Owner" showsLabel>
                  <span
                    title={chapter.owners
                      .map((role) => roleNames[role])
                      .join(", ")}
                  >
                    {chapter.owners.join(", ")}
                  </span>
                </LookCell>
              </LookLine>
              <LookLine className="look-chapter-facts">
                <LookCell
                  part="state"
                  label="Status"
                  className="look-chapter-status"
                >
                  <span>{chapterStatusNames[status]}</span>
                  {isOut && <Line className="block">{chapter.leftOut}</Line>}
                </LookCell>
                <LookCell
                  part="state"
                  label="Supervisor review"
                  className={
                    chapter.reviewed.review ? "look-reviewed" : "look-said"
                  }
                >
                  <ReviewChip reviewed={chapter.reviewed} />
                  {chapter.reviewed.at && (
                    <span className="block whitespace-nowrap">
                      {shownDay(dayOf(chapter.reviewed.at))}
                    </span>
                  )}
                </LookCell>
                <LookCell
                  part="state"
                  label="Pages"
                  showsLabel
                  className={
                    chapter.pages === undefined
                      ? "look-said"
                      : "look-chapter-pages"
                  }
                >
                  <span>{chapter.pages ?? "-"}</span>
                </LookCell>
              </LookLine>
            </LookEntry>
          )
        })}
      </LookRows>
    </LookGroup>
  )
}

// What the chapters that are needed add up to.
export function ThesisTotalsBox({
  totals: { chapters, ready, approved, pages },
}: {
  totals: { chapters: number; ready: number; approved: number; pages: number }
}) {
  return (
    <LookTotals
      title="Totals"
      items={[
        ["Chapters", `${chapters}`],
        ["Ready", ofAll(ready, chapters)],
        ["Approved", ofAll(approved, chapters)],
        ["Estimated pages", `${pages}`],
      ]}
    />
  )
}
