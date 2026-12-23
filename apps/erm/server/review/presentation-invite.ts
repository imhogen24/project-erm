import { eq } from "drizzle-orm"
import { z } from "zod"

import type { Database } from "@/db"
import { projects, toolRecords, type JsonObject } from "@/db/schema"
import { placeholdersIn } from "@imhogen/engine/tools/placeholders"
import {
  MEETING_WHEN,
  PRESENTATION_INVITE,
  PRESENTATION_MINUTES,
  agenda,
  presentationScriptFor,
  presentationSubjectFor,
} from "@/lib/presentation-invite"
import type { Transaction } from "@imhogen/engine/audit"
import { namesOf } from "@/server/contract/transmittal"
import type { Transport } from "@/server/email/email"
import { holderOf } from "@imhogen/engine/records/project-reads"
import { clientAttendees } from "@/server/meetings/attendees"
import {
  InviteRefusedError,
  emailInvite,
  inviteSequence,
} from "@/server/meetings/invite-email"
import { assertCan } from "@imhogen/engine/permissions"
import { assertProjectActive } from "@imhogen/engine/projects/projects"
import {
  unsafeLockRecord,
  type ToolRecord,
} from "@imhogen/engine/records/record"
import {
  InvalidTransitionError,
  RecordNotFoundError,
} from "@imhogen/engine/records/record-errors"
import { unsafeSetSystemValues } from "@imhogen/engine/records/set-system-values"

import {
  inviteOf,
  meetingAt,
  recipientsOf,
  savedOf,
  scriptTemplate,
} from "./presentation-digest"

export { InviteRefusedError }

type Reader = Pick<Transaction, "select">

// D6.2 cannot send yet. Each entry says what is missing, in the words the
// button shows.
export class PresentationNotReadyError extends Error {
  readonly missing: string[]

  constructor(missing: string[]) {
    super(`Not yet: ${missing.join("; ")}`)
    this.missing = missing
  }
}

// Every time is UTC, also Ghana's local time.
const sentAt = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "UTC",
})

// Where D6.2 starts before the PM saves anything: the client contact as the
// required attendee, and the sheet's script with the client, the project
// and the PM filled in. The PM can change both.
export async function presentationInviteStart(
  database: Reader,
  projectId: string
): Promise<JsonObject> {
  const [{ clientName, projectName }, pmName, client] = await Promise.all([
    namesOf(database, projectId),
    holderOf(database, projectId, "PM"),
    clientAttendees(database, projectId),
  ])

  const contact = client[0]?.name

  return {
    ...(contact && { clientAttendees: contact }),
    script: presentationScriptFor({ clientName, projectName, pmName }),
  }
}

// What 3.0 shows that the system fills: when the invite last went, and for
// when.
export function presentationInviteValues(payload: JsonObject): JsonObject {
  const values = savedOf(payload)
  const at = Date.parse(values.inviteSentAt ?? "")

  return Number.isNaN(at)
    ? {}
    : {
        inviteSent: `Sent ${sentAt.format(at)}, for ${values.inviteWhen ?? "the meeting"}`,
      }
}

// What still stops the PM sending the invite, in the words the button shows.
export function missingToPresent(
  payload: JsonObject,
  now: Date,
  hasClient = true
): string[] {
  const values = savedOf(payload)
  const missing: string[] = []

  if (!values.proposedDate) {
    missing.push("add the proposed date")
  }

  if (!values.meetingTime) {
    missing.push("add the time")
  }

  if (!values.platform?.trim()) {
    missing.push("add the platform or location")
  }

  if (!values.leadPresenter?.trim()) {
    missing.push("choose the lead presenter")
  }

  if (!values.clientAttendees?.trim()) {
    missing.push("add the required client attendees")
  }

  const at = meetingAt(values)

  if (at && at.getTime() <= now.getTime()) {
    missing.push("the proposed time has passed; choose a later one")
  }

  const template = scriptTemplate(values)

  if (!template.trim()) {
    missing.push("add the invite script")
  }

  for (const name of new Set(placeholdersIn(template))) {
    if (name !== MEETING_WHEN) {
      missing.push(`replace [${name}] in the script`)
    }
  }

  if (!hasClient) {
    missing.push("the client's email is missing from the web request")
  }

  return missing
}

async function loadInvite(database: Reader, recordId: string) {
  const [record] = z.uuid().safeParse(recordId).success
    ? await database
        .select({
          projectId: toolRecords.projectId,
          toolId: toolRecords.toolId,
        })
        .from(toolRecords)
        .where(eq(toolRecords.id, recordId))
    : []

  if (record?.toolId !== PRESENTATION_INVITE) {
    throw new RecordNotFoundError(
      `No ${PRESENTATION_INVITE} record ${recordId}`
    )
  }

  return record
}

async function heldDraft(transaction: Transaction, recordId: string) {
  const current = await unsafeLockRecord(transaction, recordId)

  if (current.state !== "draft") {
    throw new InvalidTransitionError(
      "D6.2 has been submitted, so the invite cannot change"
    )
  }

  return { current, values: savedOf(current.payload) }
}

// The PM's Send invite on D6.2: emails the client contact on the web request
// and any other client account on the project, copying the PM, with the
// script and a calendar file for 1.0's meeting. `[Date/Time]` in the script
// is filled from 1.0. It never locks D6.2. The version is reserved first and
// counts as sent only once the email has gone, so a refused email marks
// nothing sent. Pressing again sends the same invite once; a changed 1.0 or
// script goes as an update to the same meeting.
export async function sendPresentationInvite(
  database: Database,
  actor: string,
  recordId: string,
  options: { transport?: Transport; now?: Date } = {}
): Promise<ToolRecord> {
  const { projectId } = await loadInvite(database, recordId)

  await assertCan(database, actor, projectId, PRESENTATION_INVITE, "write")

  const now = options.now ?? new Date()
  const { client, to } = await recipientsOf(database, projectId)

  const prepared = await database.transaction(async (transaction) => {
    await assertProjectActive(transaction, projectId)

    const { current, values } = await heldDraft(transaction, recordId)
    const missing = missingToPresent(current.payload, now, client.length > 0)
    const invite = inviteOf(values, to)

    if (missing.length > 0 || !invite) {
      throw new PresentationNotReadyError(
        missing.length > 0 ? missing : ["check the proposed date and time"]
      )
    }

    const { digest } = invite
    const sequence = inviteSequence(values, digest)

    if (sequence !== values.inviteSequence) {
      await unsafeSetSystemValues({
        ctx: { transaction, actor },
        input: {
          recordId,
          systemValues: {
            inviteSequence: sequence,
            inviteDigest: digest,
            inviteSentAt: null,
          },
          reason: "Presentation invite prepared",
          state: "draft",
        },
      })
    }

    return { ...invite, sequence }
  })

  const [project] = await database
    .select({ name: projects.name })
    .from(projects)
    .where(eq(projects.id, projectId))

  const { meeting } = prepared

  await emailInvite(database, {
    projectId,
    recordId,
    keyPrefix: "presentation_invite",
    sequence: prepared.sequence,
    start: prepared.at,
    minutes: PRESENTATION_MINUTES,
    summary: presentationSubjectFor(project!.name),
    description: agenda.join("\n"),
    location: meeting.platform,
    attendees: to,
    subject: presentationSubjectFor(project!.name),
    body: [
      prepared.script,
      [
        `When: ${prepared.when}`,
        `Where: ${meeting.platform}`,
        `Lead presenter: ${meeting.presenter}`,
        `From your side: ${meeting.attendees}`,
      ].join("\n"),
      "The invite is attached, so you can add the meeting to your calendar.",
    ].join("\n\n"),
    now,
    transport: options.transport,
  })

  return database.transaction(async (transaction) => {
    const { current, values } = await heldDraft(transaction, recordId)

    // Already recorded for this version, the PM sent a newer one since, or
    // the draft changed while the email went: then it still reads as not
    // sent, and sending again updates the meeting.
    if (
      values.inviteSentAt ||
      values.inviteSequence !== prepared.sequence ||
      inviteOf(values, to)?.digest !== prepared.digest
    ) {
      return current
    }

    return unsafeSetSystemValues({
      ctx: { transaction, actor },
      input: {
        recordId,
        systemValues: {
          inviteSentAt: now.toISOString(),
          inviteWhen: prepared.when,
          script: prepared.script,
        },
        reason: "Presentation invite sent",
        state: "draft",
        sentText: ["script"],
      },
    })
  })
}
