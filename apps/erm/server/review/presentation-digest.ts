import { z } from "zod"

import type { Database } from "@/db"
import type { JsonObject } from "@/db/schema"
import { formatMeeting, meetingInstant, zoneLabel } from "@/lib/meeting-time"
import { MEETING_ZONE } from "@/lib/negotiation-invite"
import { fillText } from "@imhogen/engine/tools/placeholders"
import { MEETING_WHEN } from "@/lib/presentation-invite"
import { clientAttendees, projectTeam } from "@/server/meetings/attendees"
import { inviteDigest } from "@/server/meetings/invite-email"
import type { FieldError } from "@imhogen/engine/records/validate"

// D6.2's invite as the draft would send it, and the Submit check that it
// went as it stands. Kept apart from the send, which reaches the records
// module, so the records module's submit can read it.

type Reader = Pick<Database, "select">

// The parts of a saved D6.2 that sending and submitting read.
const saved = z.object({
  proposedDate: z.string().optional().catch(undefined),
  meetingTime: z.string().optional().catch(undefined),
  platform: z.string().optional().catch(undefined),
  leadPresenter: z.string().optional().catch(undefined),
  clientAttendees: z.string().optional().catch(undefined),
  script: z.string().optional().catch(undefined),
  inviteSentAt: z.string().optional().catch(undefined),
  inviteSequence: z.number().int().optional().catch(undefined),
  inviteDigest: z.string().optional().catch(undefined),
  inviteWhen: z.string().optional().catch(undefined),
})

export type Saved = z.infer<typeof saved>

export function savedOf(payload: JsonObject): Saved {
  return saved.parse(payload)
}

// The meeting's moment, read as Ghana time, or undefined until 1.0 holds a
// date and time.
export function meetingAt(values: Saved): Date | undefined {
  return values.proposedDate && values.meetingTime
    ? meetingInstant(values.proposedDate, values.meetingTime, MEETING_ZONE)
    : undefined
}

// "Tue 20 Apr 2027, 10:00 GMT".
function whenOf(at: Date): string {
  return `${formatMeeting(at, MEETING_ZONE)} ${zoneLabel(MEETING_ZONE)}`
}

// The script as the PM wrote it, with the date and time sent last put back
// as `[Date/Time]`, so a changed 1.0 fills in the new one.
export function scriptTemplate(values: Saved): string {
  const script = values.script ?? ""

  return values.inviteWhen
    ? script.replaceAll(values.inviteWhen, `[${MEETING_WHEN}]`)
    : script
}

type Attendee = { name: string; email: string }

// The invite a draft would send to `to`, and its digest: the meeting, the
// script with 1.0's date and time filled in, and who gets it. Undefined
// until 1.0 holds a date and time.
export function inviteOf(values: Saved, to: Attendee[]) {
  const at = meetingAt(values)

  if (!at) {
    return undefined
  }

  const when = whenOf(at)
  const script = fillText(scriptTemplate(values), { [MEETING_WHEN]: when })

  const meeting = {
    at: at.toISOString(),
    platform: values.platform?.trim() ?? "",
    presenter: values.leadPresenter?.trim() ?? "",
    attendees: values.clientAttendees?.trim() ?? "",
  }

  const digest = inviteDigest(
    JSON.stringify({
      meeting,
      script,
      // Sorted, so two people sharing a name in either order read the same.
      to: to.map((each) => each.email.toLowerCase()).toSorted(),
    })
  )

  return { at, when, script, meeting, digest }
}

// The client contacts and the project's PMs: who the invite goes to.
export async function recipientsOf(
  database: Reader,
  projectId: string
): Promise<{ client: Attendee[]; to: Attendee[] }> {
  const [client, team] = await Promise.all([
    clientAttendees(database, projectId),
    projectTeam(database, projectId),
  ])

  const managers = team
    .filter((member) => member.roles.includes("PM"))
    .map(({ name, email }) => ({ name, email }))

  return { client, to: [...client, ...managers] }
}

// Submit is refused while the invite the client holds is not the one the
// draft would send now, such as after the meeting moved.
export async function presentationOnSubmit(
  database: Reader,
  projectId: string,
  payload: JsonObject
): Promise<{ values: JsonObject; errors: FieldError[] }> {
  const values = savedOf(payload)

  if (!values.inviteSentAt) {
    return { values: {}, errors: [] }
  }

  const { to } = await recipientsOf(database, projectId)

  return inviteOf(values, to)?.digest === values.inviteDigest
    ? { values: {}, errors: [] }
    : {
        values: {},
        errors: [
          {
            field: "inviteSent",
            message: "The invite changed since it went; send it again",
          },
        ],
      }
}
