import { LookCell, LookFrame } from "@/components/look/frame"
import { ComingSoon } from "@/components/website/coming-soon"
import { closingFeeLines, closingFeeRows } from "@/lib/website"

// What a team pays to close its project (lib/closing-fee.ts), what that unlocks, and how
// it can be paid.
export function ClosingFees() {
  return (
    <LookFrame>
      <ul aria-label="The closing fees" className="grid gap-px lg:grid-cols-3">
        {closingFeeRows.map(({ isFor, fee, each }) => (
          <li key={isFor} className="look-cell p-(--look-pad)">
            <p className="look-body lg:min-h-12">{isFor}</p>
            <p className="look-statement mt-8 tabular-nums">{fee}</p>
            <p className="look-body mt-1 tabular-nums">
              {each} for each of four students
            </p>
          </li>
        ))}
      </ul>
      <LookCell className="px-(--look-pad) py-6">
        <ul className="look-body flex flex-col gap-2">
          {closingFeeLines.map(({ text, isComing }) => (
            <li
              key={text}
              className="flex flex-wrap items-center gap-x-3 gap-y-1"
            >
              {text}
              {isComing && <ComingSoon />}
            </li>
          ))}
        </ul>
      </LookCell>
    </LookFrame>
  )
}
