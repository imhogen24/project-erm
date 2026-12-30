import Link from "next/link"

import { EmptyState } from "@imhogen/ui/components/empty-state"
import { LookDay } from "@/components/look/day"
import {
  LookEntry,
  LookEntryFact,
  LookEntryName,
  LookEntryState,
  LookList,
} from "@/components/look/list"
import { LookPart } from "@/components/look/part"
import { MeetingChip } from "@/components/meetings/meeting-chip"
import { meetingPath } from "@/lib/project-paths"
import type { MeetingLine } from "@/lib/meetings/shown"

// The day and the times stay on one line, and the zone goes under them where there is no
// room.
function WhenLine({ when }: { when: string }) {
  const zoneAt = when.lastIndexOf(" (")

  return (
    <>
      <span className="whitespace-nowrap">{when.slice(0, zoneAt)}</span>
      {when.slice(zoneAt)}
    </>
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
    <LookPart title={title} count={meetings.length || undefined}>
      {meetings.length === 0 ? (
        <EmptyState size="inline" className="px-2 py-3" title={empty} />
      ) : (
        <LookList
          label={title}
          columns={["Meeting", "When", "Where", "People", "Status"]}
          widths="minmax(8.5rem, 1.6fr) minmax(10rem, 1fr) minmax(4rem, 0.8fr) max-content 7.25rem"
        >
          {meetings.map((meeting) => (
            <LookEntry key={meeting.id} opens>
              <LookEntryName
                sign={
                  <LookDay
                    day={meeting.when}
                    isOver={isOver || meeting.status === "cancelled"}
                  />
                }
                under={meeting.form}
              >
                <Link
                  href={meetingPath(projectId, meeting.id)}
                  className="stretched-link"
                >
                  {meeting.title}
                </Link>
              </LookEntryName>
              <LookEntryFact isStrong>
                <WhenLine when={meeting.when} />
              </LookEntryFact>
              <LookEntryFact isLong>{meeting.where}</LookEntryFact>
              <LookEntryFact className="whitespace-nowrap tabular-nums">
                {peopleText(meeting.people)}
              </LookEntryFact>
              <LookEntryState>
                <MeetingChip status={meeting.status} />
              </LookEntryState>
            </LookEntry>
          ))}
        </LookList>
      )}
    </LookPart>
  )
}
