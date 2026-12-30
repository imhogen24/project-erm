import { shownDay } from "@imhogen/engine/fields/shown-day"

import { FieldItem, TableBox } from "@imhogen/ui/components/sheet-table"
import { Line } from "@/components/table-line"
import {
  ApproveChapter,
  AskForRevisions,
  HandOverChapter,
} from "@/components/thesis/review-buttons"
import { ReviewChip } from "@/components/thesis/review-chip"
import { dayOf } from "@/lib/project-calendar"
import { draftedSectionsLabel } from "@/lib/sourced-suggestions"
import { CHAPTER_REVIEW_ID } from "@/lib/thesis-page"
import { chapterStatusNames } from "@/lib/thesis-review"
import { shownToolId } from "@/lib/tool-id"
import type { ChapterReviewBox } from "@/lib/thesis-shown"

// Where the review of a chapter stands, above its sheet, with the buttons of whoever
// reads it.
export function ChapterReview({
  projectId,
  toolId,
  shown: {
    status,
    review,
    by,
    at,
    comment,
    changedIn,
    draftedSections,
    ...shown
  },
}: {
  projectId: string
  toolId: string
  shown: ChapterReviewBox
}) {
  const { hash, isComplete, may } = shown
  const chapter = { projectId, toolId, code: shownToolId(toolId) }
  const mayHand = may.hand && status === "drafting"

  const seen =
    may.decide && status === "ready" && review && hash
      ? { ...chapter, hash, seen: review }
      : undefined

  return (
    // Takes the focus once a button is gone.
    <div id={CHAPTER_REVIEW_ID} tabIndex={-1} className="outline-none">
      <TableBox title="Review">
        <div className="grid gap-x-6 gap-y-4 p-4 @md:grid-cols-2 @3xl:grid-cols-4">
          <FieldItem label="Status">
            <span className="status-chip w-fit whitespace-nowrap">
              {chapterStatusNames[status]}
            </span>
          </FieldItem>
          <FieldItem label="Supervisor review">
            <ReviewChip reviewed={{ review, changedIn }} />
          </FieldItem>
          <FieldItem label="By">
            <Line>{by ?? "-"}</Line>
          </FieldItem>
          <FieldItem label="Date">
            <Line>{at ? shownDay(dayOf(at)) : "-"}</Line>
          </FieldItem>
          {draftedSections > 0 && (
            <FieldItem label="Drafted with AI">
              <Line>{draftedSectionsLabel(draftedSections)}</Line>
            </FieldItem>
          )}
          {comment && (
            <div className="col-span-full">
              <FieldItem label="What to change">
                <Line typed>{comment}</Line>
              </FieldItem>
            </div>
          )}
          {(mayHand || seen) && (
            <div className="col-span-full flex flex-wrap gap-2">
              {mayHand && (
                <HandOverChapter {...chapter} isComplete={isComplete} />
              )}
              {seen && review !== "approved" && <ApproveChapter {...seen} />}
              {seen && <AskForRevisions {...seen} />}
            </div>
          )}
        </div>
      </TableBox>
    </div>
  )
}
