import type { RenderedEmail } from "./html"
import type { AboutMeeting } from "./meeting-file"
import { requestEmail } from "./meeting-invitation"

// Sent to whoever stays invited once a confirmed meeting was changed. Its calendar file
// changes the entry they have.
export const meetingUpdate = (about: AboutMeeting): RenderedEmail =>
  requestEmail(about, {
    subject: "Changed",
    says: `The meeting ${about.meeting.title} has changed.`,
  })
