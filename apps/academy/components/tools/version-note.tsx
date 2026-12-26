import { shownDay } from "@imhogen/engine/fields/shown-day"

import { LineLink } from "@/components/table-line"
import { dayOf } from "@/lib/project-calendar"

// Says above a kept screen which version of it this is, with the way back.
export function VersionNote({
  number,
  approvedAt,
  backTo,
}: {
  number: number
  approvedAt: Date
  // The page of the version.
  backTo: string
}) {
  return (
    <div
      role="status"
      className="note-panel flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-sm"
    >
      <p className="font-medium">
        Version {number}, approved {shownDay(dayOf(approvedAt))}
      </p>
      <LineLink href={backTo}>Back to version {number}</LineLink>
    </div>
  )
}
