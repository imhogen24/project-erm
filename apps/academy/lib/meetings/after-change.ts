import type { Meeting } from "@/db/schema"

// Who gets which email once a confirmed meeting was changed.

// What a calendar or an invitation shows of a meeting.
const details = [
  "title",
  "date",
  "startsAt",
  "endsAt",
  "timeZone",
  "where",
  "link",
  "place",
  "agenda",
] as const satisfies readonly (keyof Meeting)[]

export type MeetingDetails = Pick<Meeting, (typeof details)[number]>

export type Changed = {
  before: MeetingDetails
  after: MeetingDetails
  // The IDs of everyone invited before the change and after it. Somebody who left the
  // project is no longer among the second.
  were: readonly string[]
  are: readonly string[]
}

export type EmailsAfter = {
  updated: string[]
  invited: string[]
  takenOff: string[]
}

export function emailsAfter({
  before,
  after,
  were,
  are,
}: Changed): EmailsAfter {
  const isMoved = details.some((key) => before[key] !== after[key])

  return {
    updated: isMoved ? are.filter((id) => were.includes(id)) : [],
    invited: are.filter((id) => !were.includes(id)),
    takenOff: were.filter((id) => !are.includes(id)),
  }
}
