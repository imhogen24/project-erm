import { meetingStatusNames, type MeetingStatus } from "@/lib/meetings/meeting"

// Orange while somebody has to confirm the meeting or change it, grey otherwise, also
// once it is cancelled.
export function MeetingChip({
  status,
  id,
}: {
  status: MeetingStatus
  // For the one on the meeting's page, which takes the focus.
  id?: string
}) {
  return (
    <span
      id={id}
      tabIndex={id === undefined ? undefined : -1}
      data-open={status === "planned" || status === "not_confirmed"}
      className="status-chip w-fit whitespace-nowrap outline-none"
    >
      {meetingStatusNames[status]}
    </span>
  )
}
