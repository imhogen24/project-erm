import { LookCell, LookFrame } from "@/components/look/frame"
import { LookLink } from "@/components/look/look-link"
import { closingFeeParts, closingFeeRows } from "@/lib/website"
import { REFUNDS_PATH } from "@/lib/website-theme"

// What a team pays to close its project (lib/closing-fee.ts). Once it can be paid in the
// app, also what that unlocks, how a team splits it and what a voucher does. Takes those
// parts as input, so a test can draw both.
export function ClosingFees({
  parts = closingFeeParts(),
}: {
  parts?: ReturnType<typeof closingFeeParts>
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
      {parts.length > 0 && (
        <>
          <div className="grid gap-px lg:grid-cols-2">
            {parts.map(({ name, says }) => (
              <LookCell key={name} className="p-(--look-pad)">
                <h3 className="look-body look-name">{name}</h3>
                <p className="look-body mt-1 max-w-[34rem] text-pretty">
                  {says}
                </p>
              </LookCell>
            ))}
          </div>
          <LookCell className="px-(--look-pad) py-3">
            <LookLink
              href={REFUNDS_PATH}
              className="look-body look-link look-focus flex min-h-11 w-fit items-center underline underline-offset-4"
            >
              Delivery and refund policy
            </LookLink>
          </LookCell>
        </>
      )}
    </LookFrame>
  )
}
