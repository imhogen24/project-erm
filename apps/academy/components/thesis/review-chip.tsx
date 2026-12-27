import { Line } from "@/components/table-line"
import { phaseCode } from "@/lib/phase-changes"
import { supervisorReviewNames } from "@/lib/thesis-review"
import type { ShownReview } from "@/lib/thesis-shown"

// What the supervisor said of a chapter, or "-". In orange while it needs somebody, and
// with the phase under it whose new version took the approval back.
export function ReviewChip({
  reviewed: { review, changedIn },
}: {
  reviewed: Pick<ShownReview, "review" | "changedIn">
}) {
  if (!review) {
    return <Line>-</Line>
  }

  return (
    <>
      <span
        className="status-chip w-fit whitespace-nowrap"
        data-open={review !== "approved"}
      >
        {supervisorReviewNames[review]}
      </span>
      {changedIn.map((phase) => (
        <Line key={phase.workbook} quiet>
          {phaseCode(phase)} changed
        </Line>
      ))}
    </>
  )
}
