import { and, eq } from "drizzle-orm"
import { z } from "zod"

import type { Database } from "@/db"
import { projects, toolRecords, type JsonObject } from "@/db/schema"
import {
  ACCEPT,
  ACCEPTANCE_FORM,
  REQUEST_REVISIONS,
  declarationTerms,
  termKeys,
} from "@/lib/acceptance-form"
import { REVISED_TDP, packageVersionFor } from "@/lib/revised-tdp"
import { SendNotReadyError } from "@/server/acknowledgement/acknowledgement"
import type { Transaction } from "@imhogen/engine/audit"
import type { Transport } from "@/server/email/email"
import { clientAndValue } from "@/server/handoff/handoff"
import { holderOf } from "@imhogen/engine/records/project-reads"
import { clientAttendees } from "@/server/meetings/attendees"
import { sendNotificationEmails } from "@/server/notifications/raise"
import { type PendingEmail } from "@imhogen/engine/notifications/raise"
import {
  PermissionDeniedError,
  assertCan,
  rolesOn,
} from "@imhogen/engine/permissions"
import { assertProjectActive } from "@imhogen/engine/projects/projects"
import { askNextSignature } from "@imhogen/engine/records/ask-signatures"
import { unsafeLockDraftIn } from "@imhogen/engine/records/lock-draft"
import {
  unsafeLockRecord,
  type ToolRecord,
} from "@imhogen/engine/records/record"
import {
  InvalidTransitionError,
  RecordNotFoundError,
} from "@imhogen/engine/records/record-errors"
import { unsafeSetSystemValues } from "@imhogen/engine/records/set-system-values"
import { ValidationError } from "@imhogen/engine/records/validate"
import type { ShownRecord } from "@/server/records/system-values"

type Reader = Pick<Transaction, "select">

const text = z.string().trim().catch("")

const signed = z.object({ signedAt: z.string() }).optional().catch(undefined)

const saved = z
  .object({
    signatory: text.optional(),
    dispatchConfirmed: z.string().optional().catch(undefined),
    decision: z.string().optional().catch(undefined),
    clientSignature: signed,
    heSignature: signed,
  })
  .catch({})

// The version of the round's locked D6.8, such as v2.0; the version the
// round's package starts as while none is locked.
export async function packageVersionOf(
  database: Reader,
  projectId: string,
  cycle: number
): Promise<string> {
  const [tdp] = await database
    .select({ payload: toolRecords.payload })
    .from(toolRecords)
    .where(
      and(
        eq(toolRecords.projectId, projectId),
        eq(toolRecords.toolId, REVISED_TDP),
        eq(toolRecords.cycle, cycle),
        eq(toolRecords.state, "locked")
      )
    )
    .limit(1)

  return text.parse(tdp?.payload.newVersion) || packageVersionFor(cycle)
}

// Where D6.10 starts before the HE saves anything: the project's client
// contact as the signatory, and the sheet's four terms with the round's
// D6.8 version filled in. The HE can change each until it is sent.
export async function acceptanceFormStart(
  database: Reader,
  projectId: string,
  cycle: number
): Promise<JsonObject> {
  const [attendees, version] = await Promise.all([
    clientAttendees(database, projectId),
    packageVersionOf(database, projectId, cycle),
  ])

  const terms = declarationTerms(version)
  const contact = attendees[0]?.name

  return {
    ...(contact && { signatory: contact }),
    ...Object.fromEntries(termKeys.map((key, index) => [key, terms[index]!])),
  }
}

// What 1.0, the decision and 3.0 show that the system fills, read live: the
// project, its client, its PM, the round's D6.8 version, the client's
// acceptance once they sign, and the day each signed.
export async function acceptanceFormValues(
  database: Reader,
  projectId: string,
  record: ShownRecord,
  cycle: number
): Promise<JsonObject> {
  const values = saved.parse(record?.payload ?? {})

  const [[project], client, leadPm, version] = await Promise.all([
    database
      .select({ name: projects.name })
      .from(projects)
      .where(eq(projects.id, projectId)),
    clientAndValue(database, projectId),
    holderOf(database, projectId, "PM"),
    packageVersionOf(database, projectId, cycle),
  ])

  return {
    projectName: project?.name ?? "",
    clientOrganization: client?.clientName ?? "",
    leadPm,
    tdpVersion: `${REVISED_TDP} ${version}`,
    ...(values.clientSignature && {
      decision: values.decision ?? ACCEPT,
      clientSignedDate: values.clientSignature.signedAt.slice(0, 10),
    }),
    ...(values.heSignature && {
      heSignedDate: values.heSignature.signedAt.slice(0, 10),
    }),
  }
}

// What stops the HE sending the form: the signatory and each term.
export function acceptanceFormMissing(payload: JsonObject): string[] {
  return [
    ...(text.parse(payload.signatory) ? [] : ["Authorized Client Signatory"]),
    ...termKeys.flatMap((key, index) =>
      text.parse(payload[key]) ? [] : [`Term ${index + 1}`]
    ),
  ]
}

async function loadForm(database: Reader, recordId: string) {
  const [record] = await database
    .select({
      projectId: toolRecords.projectId,
      toolId: toolRecords.toolId,
    })
    .from(toolRecords)
    .where(eq(toolRecords.id, recordId))

  if (!record || record.toolId !== ACCEPTANCE_FORM) {
    throw new RecordNotFoundError(`No ${ACCEPTANCE_FORM} with id ${recordId}`)
  }

  return record
}

// The HE's Send to client: records the day it went, which fixes the
// signatory and the declaration, and asks the client to sign, in the app
// and by email. The form then waits on the client's dashboard.
export async function sendAcceptanceForm(
  database: Database,
  actor: string,
  recordId: string,
  options: { now?: Date; transport?: Transport } = {}
): Promise<ToolRecord> {
  const { projectId } = await loadForm(database, recordId)

  await assertCan(database, actor, projectId, ACCEPTANCE_FORM, "write")

  const now = (options.now ?? new Date()).toISOString()
  const outbox: PendingEmail[] = []

  const sent = await database.transaction(async (transaction) => {
    await assertProjectActive(transaction, projectId)

    const current = await unsafeLockRecord(transaction, recordId)

    if (current.state !== "draft") {
      throw new InvalidTransitionError(
        `A ${current.state} record cannot be sent`
      )
    }

    if (saved.parse(current.payload).dispatchConfirmed) {
      throw new InvalidTransitionError("This form has already been sent")
    }

    const missing = acceptanceFormMissing(current.payload)

    if (missing.length > 0) {
      throw new SendNotReadyError(missing)
    }

    const confirmed = await unsafeSetSystemValues({
      ctx: { transaction, actor },
      input: {
        recordId,
        systemValues: {
          dateDispatched: now.slice(0, 10),
          dispatchConfirmed: now,
        },
        reason: "Acceptance form sent to the client",
        state: "draft",
      },
    })

    outbox.push(...(await askNextSignature(transaction, actor, confirmed)))

    return confirmed
  })

  await sendNotificationEmails(database, outbox, options.transport)

  return sent
}

// The client's Request further revisions: keeps the decision and the
// reason, and locks D6.10 without signatures, which starts the next review
// round at D6.1 and tells the PM and HE (D6.10's `announcesOnLock`). Only
// the client asks, once the form is sent and before they sign it.
export async function requestFurtherRevisions(
  database: Database,
  actor: string,
  recordId: string,
  reason: string,
  options: { transport?: Transport } = {}
): Promise<ToolRecord> {
  const { projectId } = await loadForm(database, recordId)

  if (!(await rolesOn(database, actor, projectId)).includes("Client")) {
    throw new PermissionDeniedError("Only the client may ask for revisions")
  }

  const why = reason.trim()

  if (!why) {
    throw new ValidationError([
      { field: "revisionReason", message: "Say what still needs to change" },
    ])
  }

  const outbox: PendingEmail[] = []

  const locked = await database.transaction(async (transaction) => {
    await assertProjectActive(transaction, projectId)

    const current = await unsafeLockRecord(transaction, recordId)
    const values = saved.parse(current.payload)

    if (current.state !== "draft" || !values.dispatchConfirmed) {
      throw new InvalidTransitionError(
        "Revisions can be asked for once the form is sent, before it is signed"
      )
    }

    if (values.clientSignature) {
      throw new InvalidTransitionError(
        "The form is signed, so it can no longer ask for revisions"
      )
    }

    return unsafeLockDraftIn({
      ctx: { transaction, actor, outbox },
      input: {
        recordId,
        systemValues: { decision: REQUEST_REVISIONS, revisionReason: why },
      },
    })
  })

  await sendNotificationEmails(database, outbox, options.transport)

  return locked
}
