import { addressOf, calendarFile } from "@imhogen/engine/calendar"
import { shownDay } from "@imhogen/engine/fields/shown-day"

import type { Meeting } from "@/db/schema"
import { requireEnv } from "@/env"
import { lengthOf, startOf, whenText, whereText } from "@/lib/meetings/meeting"

import { layout, type RenderedEmail } from "./html"

export type MeetingInvitationData = {
  meeting: Pick<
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
  // Its title.
  project: string
  // The one person this email goes to. Nobody else's address is in it.
  to: { name: string; email: string }
  // The names of everyone invited.
  people: readonly string[]
  link: string
  now: Date
}

// Sent to each person invited once a meeting is confirmed, with a calendar file that
// adds it to their calendar.
export function meetingInvitation({
  meeting,
  project,
  to,
  people,
  link,
  now,
}: MeetingInvitationData): RenderedEmail {
  const start = startOf(meeting)

  if (!start) {
    throw new Error(`Meeting ${meeting.id} has no start.`)
  }

  const about = [
    `Project: ${project}`,
    `When: ${whenText(meeting)}`,
    `Where: ${meeting.link ? `Online, ${meeting.link}` : whereText(meeting)}`,
    ...(meeting.agenda === ""
      ? []
      : ["Agenda:", ...meeting.agenda.split(/\r?\n/).filter((line) => line)]),
    `People: ${people.join(", ")}`,
  ]

  const lines = [
    `Hello ${to.name},`,
    `You are invited to the meeting ${meeting.title}.`,
    ...about,
  ]

  return {
    subject: `Meeting: ${meeting.title}, ${shownDay(meeting.date)}`,
    text: [...lines, `Open the meeting: ${link}`].join("\n\n"),
    html: layout(lines, link, "Open the meeting"),
    attachments: [
      {
        filename: "invite.ics",
        content: calendarFile({
          uid: `${meeting.id}@academy.imhogen`,
          sequence: meeting.sequence,
          start,
          minutes: lengthOf(meeting),
          summary: meeting.title,
          description: [...about, `Open the meeting: ${link}`].join("\n"),
          location: meeting.link ?? whereText(meeting),
          link: meeting.link ?? undefined,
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
        contentType: "text/calendar; method=REQUEST; charset=UTF-8",
      },
    ],
  }
}
