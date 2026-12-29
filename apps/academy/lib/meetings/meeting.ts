import { shownDay } from "@imhogen/engine/fields/shown-day"

import type { MeetingState, MeetingWhere } from "@/db/meeting-lists"
import { minuteOfDay, momentOf } from "@/lib/minutes/meeting-time"

export type { MeetingWhere }

// What is worked out about a planned meeting: when it is, how it stands and how it reads.

// The day and the times as they were typed, with their zone.
export type MeetingTime = {
  date: string
  startsAt: string
  endsAt: string
  timeZone: string
}

export const startOf = ({ date, startsAt, timeZone }: MeetingTime) =>
  momentOf({ date, time: startsAt, zone: timeZone })

// In minutes. The start and the end are on the same day.
export const lengthOf = ({
  startsAt,
  endsAt,
}: Pick<MeetingTime, "startsAt" | "endsAt">) =>
  (minuteOfDay(endsAt) ?? 0) - (minuteOfDay(startsAt) ?? 0)

export function endOf(meeting: MeetingTime): Date | undefined {
  const start = startOf(meeting)

  return start && new Date(start.getTime() + lengthOf(meeting) * 60_000)
}

// Whether a moment has come. One that cannot be read never does.
const hasCome = (moment: Date | undefined, now: Date) =>
  moment !== undefined && moment.getTime() <= now.getTime()

export const hasStarted = (meeting: MeetingTime, now: Date) =>
  hasCome(startOf(meeting), now)

export const hasEnded = (meeting: MeetingTime, now: Date) =>
  hasCome(endOf(meeting), now)

export type MeetingStatus =
  "planned" | "not_confirmed" | "confirmed" | "took_place" | "cancelled"

export const meetingStatusNames = {
  planned: "Planned",
  not_confirmed: "Not confirmed",
  confirmed: "Confirmed",
  took_place: "Took place",
  cancelled: "Cancelled",
} as const satisfies Record<MeetingStatus, string>

export function statusOf(
  meeting: MeetingTime & { state: MeetingState },
  now: Date
): MeetingStatus {
  if (meeting.state === "cancelled") {
    return "cancelled"
  }

  return meeting.state === "planned"
    ? hasStarted(meeting, now)
      ? "not_confirmed"
      : "planned"
    : hasEnded(meeting, now)
      ? "took_place"
      : "confirmed"
}

// Those whose end has not come, the soonest first, and all others, the newest first.
export function upcomingAndPast<Meeting extends MeetingTime>(
  meetings: readonly Meeting[],
  now: Date
) {
  const timeOf = (meeting: Meeting) => startOf(meeting)?.getTime() ?? 0

  const sorted = meetings.toSorted((one, other) => timeOf(one) - timeOf(other))

  return {
    upcoming: sorted.filter((meeting) => !hasEnded(meeting, now)),
    past: sorted.filter((meeting) => hasEnded(meeting, now)).toReversed(),
  }
}

// "18 Dec 2026, 10:00 - 11:00 (Africa/Accra)".
export const whenText = ({ date, startsAt, endsAt, timeZone }: MeetingTime) =>
  `${shownDay(date)}, ${startsAt} - ${endsAt} (${timeZone})`

export const meetingWhereNames = {
  online: "Online",
  in_person: "In person",
} as const satisfies Record<MeetingWhere, string>

// The place, or Online. The link is shown only to those who may see it.
export const whereText = ({ place }: { place: string | null }) =>
  place ?? meetingWhereNames.online
