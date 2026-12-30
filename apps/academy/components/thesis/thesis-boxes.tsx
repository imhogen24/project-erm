import { shownDay } from "@imhogen/engine/fields/shown-day"
import Link from "next/link"

import { wordOf } from "@/lib/states"
import { StateRing } from "@/components/look/state"
import { LookBlock } from "@/components/look/block"
import {
  LookList,
  LookListFact,
  LookListName,
  LookListRow,
  LookListState,
  LookListText,
} from "@/components/look/list"
import { LookDetail, LookDetails } from "@/components/look/details"
import { Line } from "@/components/table-line"
import { ChapterReviewState } from "@/components/thesis/chapter-review-state"
import { dayOf } from "@/lib/project-calendar"
import { toolPath } from "@/lib/project-paths"
import { phaseTitle } from "@/lib/project-routes"
import { roleNames } from "@/lib/role-names"
import { numberedName, type ListedChapter } from "@/lib/thesis"
import { ofAll } from "@/lib/thesis-review"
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
    <LookBlock title="Chapters" count={chapters.length}>
      <LookList
        label="Chapters"
        columns={{
          name: "Chapter",
          state: "Status",
          facts: ["Ch ID", "Owner", "Pages", "Supervisor review"],
          texts: ["Must hold", "Approved work"],
        }}
        template="minmax(0, 1fr) max-content max-content max-content 12rem 6rem"
        className="look-list-signs look-list-told"
      >
        {chapters.map((chapter) => {
          const { status } = chapter.reviewed
          const isOut = chapter.leftOut !== undefined

          return (
            <LookListRow
              key={chapter.toolId}
              opens={!isOut}
              isQuiet={isOut}
              name={
                <LookListName
                  label="Chapter"
                  lead={<StateRing kind="chapter" is={status} />}
                >
                  {isOut ? (
                    <span className="look-list-title">{chapter.name}</span>
                  ) : (
                    <Link
                      href={toolPath(projectId, chapter.toolId)}
                      className="look-list-title stretched-link"
                    >
                      {numberedName(chapter)}
                    </Link>
                  )}
                </LookListName>
              }
              state={
                <LookListState label="Status">
                  <span>{wordOf("chapter", status)}</span>
                  {isOut && <Line>{chapter.leftOut}</Line>}
                </LookListState>
              }
              facts={
                <>
                  <LookListFact label="Ch ID" className="tabular-nums">
                    <span>{chapter.id}</span>
                  </LookListFact>
                  <LookListFact label="Owner" says>
                    <span
                      title={chapter.owners
                        .map((role) => roleNames[role])
                        .join(", ")}
                    >
                      {chapter.owners.join(", ")}
                    </span>
                  </LookListFact>
                  <LookListFact label="Pages" says className="tabular-nums">
                    {chapter.pages !== undefined && (
                      <span>{chapter.pages}</span>
                    )}
                  </LookListFact>
                  <LookListFact label="Supervisor review">
                    {chapter.reviewed.review && (
                      <span className="look-together">
                        <ChapterReviewState reviewed={chapter.reviewed} />
                        {chapter.reviewed.at && (
                          <span className="whitespace-nowrap">
                            {shownDay(dayOf(chapter.reviewed.at))}
                          </span>
                        )}
                      </span>
                    )}
                  </LookListFact>
                </>
              }
              texts={
                <>
                  <LookListText label="Must hold">
                    <Line>{chapter.mustHold}</Line>
                  </LookListText>
                  <LookListText label="Approved work" says>
                    {chapter.work.length > 0 && (
                      <span>{chapter.work.map(workText).join("; ")}</span>
                    )}
                  </LookListText>
                </>
              }
            />
          )
        })}
      </LookList>
    </LookBlock>
  )
}

// What the chapters that are needed add up to.
export function ThesisTotalsBox({
  totals: { chapters, ready, approved, pages },
}: {
  totals: { chapters: number; ready: number; approved: number; pages: number }
}) {
  return (
    <LookBlock title="Totals" isTitleHidden>
      <LookDetails className="look-figures px-2">
        <LookDetail label="Chapters">{chapters}</LookDetail>
        <LookDetail label="Ready">{ofAll(ready, chapters)}</LookDetail>
        <LookDetail label="Approved">{ofAll(approved, chapters)}</LookDetail>
        <LookDetail label="Estimated pages">{pages}</LookDetail>
      </LookDetails>
    </LookBlock>
  )
}
