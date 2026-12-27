import { LineLink } from "@/components/table-line"
import { earlierVersionName } from "@/lib/phase-state"

// Says above a kept screen which version of it this is, with the way back.
export function VersionNote({
  number,
  approvedAt,
  isThesisOnly,
  backTo,
}: {
  number: number
  approvedAt: Date
  isThesisOnly: boolean
  // The page of the version.
  backTo: string
}) {
  return (
    <div
      role="status"
      className="note-panel flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-sm"
    >
      <p className="font-medium">
        {earlierVersionName({ number, approvedAt, isThesisOnly })}
      </p>
      <LineLink href={backTo}>Back to version {number}</LineLink>
    </div>
  )
}
