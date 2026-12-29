import Link from "next/link"

import { EmptyState } from "@imhogen/ui/components/empty-state"
import {
  DataCell,
  DataRow,
  DataTable,
  TableBox,
} from "@imhogen/ui/components/sheet-table"
import { widthsOf } from "@imhogen/ui/lib/column-widths"
import { MeetingChip } from "@/components/meetings/meeting-chip"
import { Line } from "@/components/table-line"
import { meetingPath } from "@/lib/project-paths"
import type { MeetingLine } from "@/lib/meetings/shown"

// The day stays on one line and so do the times. Where there is no room for both, as in a
// card on a small phone, the times go under the day, and the zone under them.
function WhenLine({ when }: { when: string }) {
  const timesAt = when.indexOf(", ") + 1
  const zoneAt = when.lastIndexOf(" (")

  return (
    <Line>
      <span className="whitespace-nowrap">{when.slice(0, timesAt)}</span>{" "}
      <span className="whitespace-nowrap">
        {when.slice(timesAt + 1, zoneAt)}
      </span>
      {when.slice(zoneAt)}
    </Line>
  )
}

// The upcoming or the past meetings of a project. A row opens from anywhere on it.
export function MeetingsBox({
  projectId,
  title,
  empty,
  meetings,
}: {
  projectId: string
  title: string
  empty: string
  meetings: readonly MeetingLine[]
}) {
  return (
    <TableBox title={title}>
      {meetings.length === 0 ? (
        <EmptyState size="inline" title={empty} />
      ) : (
        <DataTable
          label={title}
          columns={["Meeting", "When", "Where", "People", "Status"]}
          widths={widthsOf(["long", "text", "text", "short", "short"])}
        >
          {meetings.map((meeting) => (
            <DataRow key={meeting.id} className="link-tile relative">
              <DataCell label="Meeting" className="@xl:min-w-56">
                <Link
                  href={meetingPath(projectId, meeting.id)}
                  className="stretched-link font-medium [overflow-wrap:anywhere]"
                >
                  {meeting.title}
                </Link>
                <Line quiet>{meeting.form}</Line>
              </DataCell>
              <DataCell label="When" className="@xl:min-w-60">
                <WhenLine when={meeting.when} />
              </DataCell>
              <DataCell label="Where" className="@xl:min-w-32">
                <Line typed>{meeting.where}</Line>
              </DataCell>
              <DataCell label="People">
                <span className="tabular-nums">{meeting.people}</span>
              </DataCell>
              <DataCell label="Status">
                <MeetingChip status={meeting.status} />
              </DataCell>
            </DataRow>
          ))}
        </DataTable>
      )}
    </TableBox>
  )
}
