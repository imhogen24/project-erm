import type { ActionContext } from "@imhogen/engine/context"
import type { EmailEntry } from "@imhogen/engine/email"

import { env } from "@/env"

import { sendEmail } from "./email"
import type { RenderedEmail } from "./templates/html"

// An email to send once the change it is about is saved. Its key is made from
// what it is about, the event and the person, so a repeat never sends twice.
export type QueuedEmail = EmailEntry & { write: () => RenderedEmail }

export const linkTo = (path: string) =>
  `${env.BETTER_AUTH_URL.replace(/\/+$/, "")}${path}`

// Sends the emails after the change is saved. A failed one never undoes the
// change: sendEmail logs a failed send, and what stops it before that leaves no
// row, so it is logged here. The error may quote the address, so only the
// email's key is kept, which is made of ids.
export async function sendQueued(
  { database, transport }: Pick<ActionContext, "database" | "transport">,
  emails: readonly QueuedEmail[]
): Promise<void> {
  for (const { write, ...entry } of emails) {
    try {
      await sendEmail(database, entry, write, transport)
    } catch {
      console.error(`Email ${entry.kind} was not sent: ${entry.key}`)
    }
  }
}
