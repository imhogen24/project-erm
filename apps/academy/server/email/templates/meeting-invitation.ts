import { shownDay } from "@imhogen/engine/fields/shown-day"

import { layout, type RenderedEmail } from "./html"
import { linesAbout, meetingFile, type AboutMeeting } from "./meeting-file"

// An email with everything about the meeting and a calendar file that adds it to a
// calendar, or changes what is there.
export function requestEmail(
  about: AboutMeeting,
  { subject, says }: { subject: string; says: string }
): RenderedEmail {
  const { meeting, to, link, now } = about
  const facts = linesAbout(about)
  const lines = [`Hello ${to.name},`, says, ...facts]

  return {
    subject: `${subject}: ${meeting.title}, ${shownDay(meeting.date)}`,
    text: [...lines, `Open the meeting: ${link}`].join("\n\n"),
    html: layout(lines, link, "Open the meeting"),
    attachments: [
      meetingFile({
        method: "REQUEST",
        meeting,
        to,
        description: [...facts, `Open the meeting: ${link}`].join("\n"),
        now,
      }),
    ],
  }
}

// Sent to each person invited once a meeting is confirmed, and to whoever is added later.
export const meetingInvitation = (about: AboutMeeting): RenderedEmail =>
  requestEmail(about, {
    subject: "Meeting",
    says: `You are invited to the meeting ${about.meeting.title}.`,
  })
