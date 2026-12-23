// The engine's notifications for records, with the ERM's app definition loaded
// first, and what only the ERM does with them: telling the PM and OM when the
// client changes their request, and sending the emails in the ERM's words.
import "@/server/app-definition"

import type { Database } from "@/db"
import { env } from "@/env"
import type { Transaction } from "@imhogen/engine/audit"
import { notify } from "@imhogen/engine/notifications/notifications"
import {
  holdersOf,
  projectName,
  toolPath,
  type PendingEmail,
} from "@imhogen/engine/notifications/raise"
import { sendEmail, type Transport } from "@/server/email/email"

export * from "@imhogen/engine/notifications/raise"

type RecordRef = { id: string; projectId: string; toolId: string }

// The project's PM and OM, once the client sends D1.1 again after an approved
// change request, so they can look at what changed.
export async function notifyClientChanged(
  transaction: Transaction,
  actor: string,
  record: RecordRef
): Promise<void> {
  const team = await holdersOf(transaction, record.projectId, ["PM", "OM"])

  await notify(transaction, {
    personIds: team.filter((personId) => personId !== actor),
    kind: "client_changed",
    title: `The client changed their request on ${await projectName(transaction, record.projectId)}`,
    projectId: record.projectId,
    recordId: record.id,
    path: toolPath(record.projectId, record.toolId),
  })
}

// Runs after the action's transaction commits. A failed email never fails the
// action: sendEmail logs a failed send itself, and anything that stops it
// before then, such as a bad address or no BETTER_AUTH_URL, leaves no email
// row, so it is logged here, without the address.
export async function sendNotificationEmails(
  database: Database,
  pending: readonly PendingEmail[],
  transport?: Transport
): Promise<void> {
  for (const email of pending) {
    try {
      const link = `${env.BETTER_AUTH_URL.replace(/\/+$/, "")}${email.path}`

      if (email.kind === "assigned") {
        await sendEmail(
          database,
          {
            to: email.to,
            kind: email.kind,
            data: { projectName: email.projectName, link },
            projectId: email.projectId,
            key: email.key,
          },
          transport
        )

        continue
      }

      if (email.kind === "signature_needed") {
        await sendEmail(
          database,
          {
            to: email.to,
            kind: email.kind,
            data: {
              recordTitle: email.recordTitle,
              signature: email.signature,
              link,
            },
            projectId: email.projectId,
            recordId: email.recordId,
            key: email.key,
          },
          transport
        )

        continue
      }

      if (email.kind === "form_waiting") {
        await sendEmail(
          database,
          {
            to: email.to,
            kind: email.kind,
            data: {
              recordTitle: email.recordTitle,
              projectName: email.projectName,
              link,
            },
            projectId: email.projectId,
            key: email.key,
          },
          transport
        )

        continue
      }

      if (
        email.kind === "lock_announced" ||
        email.kind === "submit_announced" ||
        email.kind === "row_announced"
      ) {
        await sendEmail(
          database,
          {
            to: email.to,
            kind: email.kind,
            data: {
              recordTitle: email.recordTitle,
              message: email.message,
              link,
            },
            projectId: email.projectId,
            recordId: email.recordId,
            key: email.key,
          },
          transport
        )

        continue
      }

      if (email.kind === "sent_back") {
        await sendEmail(
          database,
          {
            to: email.to,
            kind: email.kind,
            data: {
              recordTitle: email.recordTitle,
              reason: email.reason,
              link,
            },
            projectId: email.projectId,
            recordId: email.recordId,
            key: email.key,
          },
          transport
        )

        continue
      }

      await sendEmail(
        database,
        {
          to: email.to,
          kind: email.kind,
          data: { recordTitle: email.recordTitle, link },
          projectId: email.projectId,
          recordId: email.recordId,
          key: email.key,
        },
        transport
      )
    } catch (error) {
      console.error("Notification email dropped before sending", {
        key: email.key,
        kind: email.kind,
        error: error instanceof Error ? error.message : String(error),
      })
    }
  }
}
