import type { Reader } from "@imhogen/engine/permissions"
import { like } from "drizzle-orm"

import { emailLog, type Meeting } from "@/db/schema"
import { lastTryOf, type EmailTry } from "@/lib/meetings/invitation-state"
import { meetingPath } from "@/lib/project-paths"
import { linkTo, type QueuedEmail } from "@/server/email/queued-email"
import { meetingCancellation } from "@/server/email/templates/meeting-cancellation"
import { meetingInvitation } from "@/server/email/templates/meeting-invitation"
import { meetingUpdate } from "@/server/email/templates/meeting-update"
import { namesOf } from "@/server/minutes/minutes-people"
import { emailsOf, type ProjectPerson } from "@/server/projects/project-people"
import { emailAbout } from "@/server/projects/tell-people"

// The emails about a meeting, one for each person, and what the email log says of them.

// With everyone's address, also of somebody who left the project.
export async function withAddresses(
  database: Reader,
  personIds: readonly string[]
): Promise<ProjectPerson[]> {
  const names = await namesOf(database, [...personIds])
  const addresses = await emailsOf(database, [...personIds])

  return personIds.flatMap((id) => {
    const email = addresses.find((each) => each.id === id)?.email

    return email === undefined ? [] : { id, name: names.get(id) ?? "", email }
  })
}

type About = { projectId: string; meeting: Meeting; now: Date }

// `sequence` is the meeting's, or the one this person was last sent.
const queued = (
  { projectId, meeting }: About,
  person: ProjectPerson,
  write: QueuedEmail["write"]
) =>
  emailAbout(
    projectId,
    person,
    "meeting",
    `${meeting.id}-${meeting.sequence}`,
    write
  )

// An invitation, or an update for whoever was invited before.
export const requestTo = (
  about: About & { project: string; people: readonly string[] },
  person: ProjectPerson,
  isUpdate: boolean
): QueuedEmail =>
  queued(about, person, () =>
    (isUpdate ? meetingUpdate : meetingInvitation)({
      meeting: about.meeting,
      project: about.project,
      to: person,
      people: about.people,
      link: linkTo(meetingPath(about.projectId, about.meeting.id)),
      now: about.now,
    })
  )

export const cancellationTo = (
  about: About & { reason?: string },
  person: ProjectPerson,
  // Somebody who left the project cannot open the meeting.
  isOnProject: boolean
): QueuedEmail =>
  queued(about, person, () =>
    meetingCancellation({
      meeting: about.meeting,
      to: person,
      reason: about.reason,
      link: linkTo(
        isOnProject ? meetingPath(about.projectId, about.meeting.id) : "/"
      ),
      linkText: isOnProject ? "Open the meeting" : "Open IMHOGEN Academy",
      now: about.now,
    })
  )

// The lines of the email log about one meeting.
export const triesOf = (
  database: Reader,
  meetingId: string
): Promise<EmailTry[]> =>
  database
    .select({ key: emailLog.key, status: emailLog.status })
    .from(emailLog)
    .where(like(emailLog.key, `meeting-${meetingId}-%`))

// How the last email meant for one person went.
export const lastTryTo = (
  tries: readonly EmailTry[],
  meetingId: string,
  { personId, sequence }: { personId: string; sequence: number }
) => lastTryOf(`meeting-${meetingId}-${sequence}-${personId}`, tries)
