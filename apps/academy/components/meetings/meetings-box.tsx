import Link from "next/link"

import { LookBlock, LookNothing } from "@/components/look/block"
import { LookDay } from "@/components/look/day"
import {
  LookList,
  LookListFact,
  LookListName,
  LookListRow,
  LookListState,
} from "@/components/look/list"
import { MeetingChip } from "@/components/meetings/meeting-chip"
import { meetingPath } from "@/lib/project-paths"
import type { MeetingLine } from "@/lib/meetings/shown"

// The day and the times stay on one line, and the zone goes under them where there is no
// room.
function WhenLine({ when }: { when: string }) {
  const zoneAt = when.lastIndexOf(" (")

  return (
    <span className="text-foreground">
      <span className="whitespace-nowrap">{when.slice(0, zoneAt)}</span>
      {when.slice(zoneAt)}
    </span>
  )
}

const peopleText = (people: number) =>
  people === 1 ? "1 person" : `${people} people`

// The upcoming or the past meetings of a project. A row opens from anywhere on it.
export function MeetingsBox({
  projectId,
  title,
  empty,
  meetings,
  isOver = false,
}: {
  projectId: string
  title: string
  empty: string
  meetings: readonly MeetingLine[]
  // Their days have been.
  isOver?: boolean
}) {
  return (
    <LookBlock title={title} count={meetings.length || undefined}>
      {meetings.length === 0 ? (
        <LookNothing title={empty} />
      ) : (
        <LookList
          label={title}
          columns={{
            name: "Meeting",
            facts: ["When", "Where", "People"],
            state: "Status",
          }}
          template="minmax(8.5rem, 1.6fr) minmax(10rem, 1fr) minmax(4rem, 0.8fr) max-content 7.25rem"
          className="look-list-days"
        >
          {meetings.map((meeting) => (
            <LookListRow
              key={meeting.id}
              opens
              name={
                <LookListName
                  label="Meeting"
                  lead={
                    <LookDay
                      day={meeting.when}
                      isOver={isOver || meeting.status === "cancelled"}
                    />
                  }
                >
                  <Link
                    href={meetingPath(projectId, meeting.id)}
                    className="look-list-title stretched-link"
                  >
                    {meeting.title}
                  </Link>
                  <span>{meeting.form}</span>
                </LookListName>
              }
              state={
                <LookListState label="Status">
                  <MeetingChip status={meeting.status} />
                </LookListState>
              }
              facts={
                <>
                  <LookListFact label="When">
                    <WhenLine when={meeting.when} />
                  </LookListFact>
                  <LookListFact label="Where">
                    <span className="[overflow-wrap:anywhere]">
                      {meeting.where}
                    </span>
                  </LookListFact>
                  <LookListFact label="People">
                    <span className="whitespace-nowrap tabular-nums">
                      {peopleText(meeting.people)}
                    </span>
                  </LookListFact>
                </>
              }
            />
          ))}
        </LookList>
      )}
    </LookBlock>
  )
}
