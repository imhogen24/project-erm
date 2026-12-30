import { and, eq, inArray } from "drizzle-orm"
import { z } from "zod"

import type { Database } from "@/db"
import { files, toolRecords, type JsonObject } from "@/db/schema"
import {
  DELIVERY_TRANSMITTAL,
  deliveryTransmittalRows,
  packageScriptFor,
  packageSubjectFor,
} from "@/lib/delivery-transmittal"
import { getApp } from "@imhogen/engine/app-definition"
import { fileIdOf } from "@imhogen/engine/fields/file-reference"
import {
  EmailRefusedError,
  SendNotReadyError,
  acknowledgementDraft,
} from "@/server/acknowledgement/acknowledgement"
import type { Transaction } from "@imhogen/engine/audit"
import { namesOf } from "@/server/contract/transmittal"
import { getTransport, sendEmail, type Transport } from "@/server/email/email"
import { storeOf, type Storages } from "@imhogen/engine/files/storage"
import { holderOf } from "@imhogen/engine/records/project-reads"
import { assertCan } from "@imhogen/engine/permissions"
import { assertProjectActive } from "@imhogen/engine/projects/projects"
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
import { assertSubmittable } from "@imhogen/engine/records/submit-checks"

type Reader = Pick<Transaction, "select">

const text = z.string().trim().catch("")

const rows = z.array(z.record(z.string(), z.unknown()).catch({})).catch([])

// Every time is UTC, also Ghana's local time.
const dayAndTime = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "UTC",
})

// Where D6.1 starts before the PM saves anything: the client's email from
// their request, the sheet's three files, and the sheet's script with the
// client, the project and the PM filled in. The PM can change each until it
// is sent.
export async function deliveryTransmittalStart(
  database: Pick<Database, "select">,
  projectId: string
): Promise<JsonObject> {
  const [{ sentTo }, { projectName, clientName }, pmName] = await Promise.all([
    acknowledgementDraft(database, projectId),
    namesOf(database, projectId),
    holderOf(database, projectId, "PM"),
  ])

  return {
    ...(sentTo && { sentTo }),
    tdp: deliveryTransmittalRows(),
    script: packageScriptFor({ clientName, projectName, pmName }),
  }
}

// What 1.0's pink fields show: the project and its client always, and until
// it is sent, the project's PM as the sender. Once sent, who sent it is
// stored and shown instead.
export async function deliveryTransmittalValues(
  database: Reader,
  projectId: string,
  payload: JsonObject
): Promise<JsonObject> {
  const [{ projectName, clientName }, pmName] = await Promise.all([
    namesOf(database, projectId),
    holderOf(database, projectId, "PM"),
  ])

  return {
    projectClient: `${projectName} / ${clientName}`,
    ...(!text.parse(payload.dateSent) && { sentBy: pmName }),
  }
}

async function loadTransmittal(database: Reader, recordId: string) {
  const [record] = await database
    .select({ projectId: toolRecords.projectId, toolId: toolRecords.toolId })
    .from(toolRecords)
    .where(eq(toolRecords.id, recordId))

  if (record?.toolId !== DELIVERY_TRANSMITTAL) {
    throw new RecordNotFoundError(
      `No ${DELIVERY_TRANSMITTAL} record ${recordId}`
    )
  }

  return record
}

// The uploaded files 2.0 attaches, in its order.
async function attachedFiles(
  database: Reader,
  projectId: string,
  payload: JsonObject
) {
  const ids = rows
    .parse(payload.tdp)
    .flatMap((row) => fileIdOf(text.parse(row.attachment)) ?? [])

  if (ids.length === 0) {
    return []
  }

  const found = await database
    .select({
      id: files.id,
      key: files.key,
      name: files.name,
      contentType: files.contentType,
      storage: files.storage,
    })
    .from(files)
    .where(and(inArray(files.id, ids), eq(files.projectId, projectId)))

  // A file the record points at that is no longer on the project would
  // leave the email short, so Send stops instead.
  if (found.length < new Set(ids).size) {
    throw new SendNotReadyError([
      "every file in 2.0 to still be on the project: upload the missing one again",
    ])
  }

  return ids.flatMap((id) => found.find((file) => file.id === id) ?? [])
}

// The PM's Send on D6.1, which is its submit: it refuses what Submit would,
// such as a file not marked QA verified, naming the row. Otherwise Date
// Sent and Sent By are filled in, which freezes 1.0, 2.0 and the script, so
// an edit saved meanwhile cannot make the record differ from the email.
// Then the client is emailed the script with every attached file, a copy
// is kept, and D6.1 locks, which opens D6.2. The record's ID is the email's
// key, so pressing twice sends one email; when the email service refuses
// it, the date is cleared again and the PM can send again.
export async function sendDeliveryTransmittal(
  database: Database,
  actor: string,
  recordId: string,
  options: { transport?: Transport; now?: Date; storage?: Storages } = {}
): Promise<ToolRecord> {
  const { projectId } = await loadTransmittal(database, recordId)

  await assertCan(database, actor, projectId, DELIVERY_TRANSMITTAL, "write")

  const now = options.now ?? new Date()
  const { projectName } = await namesOf(database, projectId)
  const pmName = await holderOf(database, projectId, "PM")

  const prepared = await database.transaction(async (transaction) => {
    await assertProjectActive(transaction, projectId)

    const current = await unsafeLockRecord(transaction, recordId)

    if (current.state !== "draft") {
      throw new InvalidTransitionError(
        current.state === "approved" || current.state === "locked"
          ? "This package has already been sent"
          : `A ${current.state} record cannot be sent`
      )
    }

    await assertSubmittable(transaction, current)

    // A Send cut short keeps the time it started.
    if (!text.parse(current.payload.dateSent)) {
      await unsafeSetSystemValues({
        ctx: { transaction, actor },
        input: {
          recordId,
          systemValues: {
            dateSent: now.toISOString().slice(0, 10),
            sentBy: pmName,
          },
          reason: "Sending the Technical Data Package to the client",
          state: "draft",
        },
      })
    }

    return {
      to: text.parse(current.payload.sentTo),
      script: text.parse(current.payload.script),
      files: await attachedFiles(transaction, projectId, current.payload),
    }
  })

  const sent = await (async () => {
    try {
      const attachments = await Promise.all(
        prepared.files.map(async (file) => ({
          filename: file.name,
          contentType: file.contentType,
          content: (
            await storeOf(
              options.storage ?? getApp().storages(),
              file.storage
            ).read(file.key)
          ).toString("base64"),
        }))
      )

      return await sendEmail(
        database,
        {
          to: prepared.to,
          kind: "package_transmittal",
          data: {
            subject: packageSubjectFor(projectName),
            body: prepared.script,
            attachments,
          },
          projectId,
          recordId,
          key: `package_transmittal:${recordId}`,
          keepCopy: true,
        },
        options.transport ?? getTransport()
      )
    } catch (error) {
      return {
        status: "failed" as const,
        error: error instanceof Error ? error.message : String(error),
      }
    }
  })()

  if (sent.status !== "sent" && sent.status !== "delivered") {
    // Only a refused email is undone: one still queued is another press's,
    // which records itself.
    if (sent.status === "failed") {
      await database.transaction((transaction) =>
        unsafeSetSystemValues({
          ctx: { transaction, actor },
          input: {
            recordId,
            systemValues: { dateSent: null, sentBy: null },
            reason: "The email service refused the Technical Data Package",
            state: "draft",
          },
        })
      )
    }

    throw new EmailRefusedError(
      sent.status === "failed"
        ? `The email service did not send it: ${sent.error ?? "no reason given"}. Press Send to try again.`
        : "This package is already being sent. Reload the page in a moment."
    )
  }

  const count = prepared.files.length

  return database.transaction((transaction) =>
    unsafeLockDraftIn({
      ctx: { transaction, actor },
      input: {
        recordId,
        systemValues: {
          emailSent: `Sent ${dayAndTime.format(now)} to ${prepared.to}, with ${count} file${count === 1 ? "" : "s"}`,
        },
      },
    })
  )
}
