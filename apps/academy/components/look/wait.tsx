import { cn } from "@imhogen/ui/lib/utils"
import {
  SILENT_AFTER_WORKING_DAYS,
  waitedText,
  workingDaysWaited,
} from "@/lib/working-days"

// How long something has waited for a person, as the working days they have for it: one
// piece for each, lit once it has passed. From the last on the words are in full ink too.
export function LookWait({ since, now }: { since: Date; now: Date }) {
  const days = workingDaysWaited(since, now)

  return (
    <span
      data-long={days >= SILENT_AFTER_WORKING_DAYS}
      className="look-wait whitespace-nowrap"
    >
      <span aria-hidden className="look-wait-days">
        {Array.from({ length: SILENT_AFTER_WORKING_DAYS }, (_, index) => (
          <span key={index} className={cn(index < days && "is-passed")} />
        ))}
      </span>
      {waitedText(since, now)}
    </span>
  )
}
