import { LineLink } from "@/components/table-line"
import { changeMessages } from "@/lib/phase-changes"
import { closingFeePath } from "@/lib/project-paths"

// On the page of the last phase, from the day it opens until the fee is settled.
export function FeeOwedNote({ projectId }: { projectId: string }) {
  return (
    <div
      role="status"
      className="note-panel flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-sm"
    >
      <p className="font-medium">{changeMessages.closingFeeOwed}</p>
      <LineLink href={closingFeePath(projectId)}>Open Closing fee</LineLink>
    </div>
  )
}
