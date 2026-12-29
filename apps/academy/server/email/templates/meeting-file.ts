import {
  addressOf,
  calendarFile,
  calendarFileType,
  type CalendarMethod,
} from "@imhogen/engine/calendar"

import type { Meeting } from "@/db/schema"
import { requireEnv } from "@/env"
import { lengthOf, startOf, whenText, whereText } from "@/lib/meetings/meeting"

// What the emails about a meeting share.

export type EmailedMeeting = Pick<
  Meeting,
  | "id"
  | "sequence"
  | "title"
  | "date"
  | "startsAt"
  | "endsAt"
  | "timeZone"
  | "link"
  | "place"
  | "agenda"
>

export type AboutMeeting = {
  meeting: EmailedMeeting
  // Its title.
  project: string
  // The one person this email goes to. Nobody else's address is in it.
  to: { name: string; email: string }
  // The names of everyone invited.
  people: readonly string[]
  link: string
  now: Date
}

export const linesAbout = ({
  meeting,
  project,
  people,
}: Pick<AboutMeeting, "meeting" | "project" | "people">): string[] => [
  `Project: ${project}`,
  `When: ${whenText(meeting)}`,
  `Where: ${meeting.link ? `Online, ${meeting.link}` : whereText(meeting)}`,
  ...(meeting.agenda === ""
    ? []
    : ["Agenda:", ...meeting.agenda.split(/\r?\n/).filter((line) => line)]),
  `People: ${people.join(", ")}`,
]

// The calendar file, with only the person it goes to. The UID never changes, so a later
// file is about the same entry.
export function meetingFile({
  method,
  meeting,
  to,
  description,
  now,
}: Pick<AboutMeeting, "meeting" | "to" | "now"> & {
  method: CalendarMethod
  description: string
}) {
  const start = startOf(meeting)

  if (!start) {
    throw new Error(`Meeting ${meeting.id} has no start.`)
  }

  // Whoever is no longer invited needs no link.
  const link = method === "CANCEL" ? undefined : (meeting.link ?? undefined)

  return {
    filename: "invite.ics",
    content: calendarFile({
      method,
      uid: `${meeting.id}@academy.imhogen`,
      sequence: meeting.sequence,
      start,
      minutes: lengthOf(meeting),
      summary: meeting.title,
      description,
      location: link ?? whereText(meeting),
      link,
      app: "Academy",
      organizer: {
        name: "IMHOGEN Academy",
        email: addressOf(requireEnv("EMAIL_FROM")),
      },
      attendees: [to],
      // The sender's mailbox is not read.
      asksReply: false,
      now,
    }),
    contentType: calendarFileType(method),
  }
}
