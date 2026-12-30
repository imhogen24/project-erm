import { LookState } from "@/components/look/state"
import { Line } from "@/components/table-line"
import { phaseCode } from "@/lib/phase-changes"
import type { ShownReview } from "@/lib/thesis-shown"

// What the supervisor said of a chapter, or "-", with the phase under it whose new version
// took the approval back.
export function ChapterReviewState({
  reviewed: { review, changedIn },
}: {
  reviewed: Pick<ShownReview, "review" | "changedIn">
}) {
  if (!review) {
    return <Line>-</Line>
  }

  return (
    <>
      <LookState kind="chapter_review" is={review} />
      {changedIn.map((phase) => (
        <Line key={phase.workbook} quiet>
          {phaseCode(phase)} changed
        </Line>
      ))}
    </>
  )
}
