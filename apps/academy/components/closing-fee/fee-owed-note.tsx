import { LookMessage } from "@/components/look/message"
import { LineLink } from "@/components/table-line"
import { changeMessages } from "@/lib/phase-changes"
import { closingFeePath } from "@/lib/project-paths"

// On the page of the last phase, from the day it opens until the fee is settled.
export function FeeOwedNote({ projectId }: { projectId: string }) {
  return (
    <LookMessage
      action={
        <LineLink href={closingFeePath(projectId)}>Open Closing fee</LineLink>
      }
    >
      <p>{changeMessages.closingFeeOwed}</p>
    </LookMessage>
  )
}
