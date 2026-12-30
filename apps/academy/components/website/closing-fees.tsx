import { LookCell, LookFrame } from "@/components/look/frame"
import { closingFeeLines, closingFeeRows } from "@/lib/website"

// What a team pays to close its project (lib/closing-fee.ts). Once it can be paid in the
// app, also what that unlocks and how. Takes those lines as input, so a test can draw both.
export function ClosingFees({
  lines = closingFeeLines(),
}: {
  lines?: string[]
}) {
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
      {lines.length > 0 && (
        <LookCell className="px-(--look-pad) py-6">
          {lines.map((line) => (
            <p key={line} className="look-body">
              {line}
            </p>
          ))}
        </LookCell>
      )}
    </LookFrame>
  )
}
