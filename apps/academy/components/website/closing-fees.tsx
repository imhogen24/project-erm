import { LookCell, LookFrame } from "@/components/look/frame"
import { FeeShares } from "@/components/website/fee-shares"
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
      <FeeShares rows={closingFeeRows} />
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
