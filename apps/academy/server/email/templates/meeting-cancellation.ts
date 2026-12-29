import { shownDay } from "@imhogen/engine/fields/shown-day"

import { whenText } from "@/lib/meetings/meeting"

import { layout, type RenderedEmail } from "./html"
import { meetingFile, type AboutMeeting } from "./meeting-file"

export type MeetingCancellationData = Pick<
  AboutMeeting,
  "meeting" | "to" | "now"
> & {
  // Why the meeting is cancelled. Left out for one person who is no longer invited.
  reason?: string
  // Where the button leads, and what it says.
  link: string
  linkText: string
}

// Sent to everyone invited once a meeting is cancelled, or to one person who was taken
// off it. Its calendar file takes the meeting out of their calendar.
export function meetingCancellation({
  meeting,
  to,
  reason,
  link,
  linkText,
  now,
}: MeetingCancellationData): RenderedEmail {
  const facts = [
    reason === undefined
      ? "You are no longer invited to this meeting."
      : "This meeting is cancelled.",
    `Meeting: ${meeting.title}`,
    `When: ${whenText(meeting)}`,
    ...(reason === undefined
      ? []
      : reason
          .split(/\r?\n/)
          .filter((line) => line)
          .map((line, index) => (index === 0 ? `Reason: ${line}` : line))),
  ]

  const lines = [`Hello ${to.name},`, ...facts]

  return {
    subject: `Cancelled: ${meeting.title}, ${shownDay(meeting.date)}`,
    text: [...lines, `${linkText}: ${link}`].join("\n\n"),
    html: layout(lines, link, linkText),
    attachments: [
      meetingFile({
        method: "CANCEL",
        meeting,
        to,
        description: facts.join("\n"),
        now,
      }),
    ],
  }
}
