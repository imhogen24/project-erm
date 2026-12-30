import { randomUUID } from "node:crypto"

import { and, count, eq, gt, ne, sql } from "drizzle-orm"
import { Resend } from "resend"
import { z } from "zod"

import type { Database } from "../db"
import { emailLog } from "../db/schema"
import { EngineError } from "../errors/engine-error"

export type EmailMessage = {
  from: string
  to: string
  // Copied openly. Left out when there are none.
  cc?: string[]
  // Where a reply goes. Left out, it goes to the sender's address.
  replyTo?: string
  subject: string
  text: string
  html: string
  // Files sent with it, such as a calendar invite.
  attachments?: EmailAttachment[]
}

export type EmailAttachment = {
  filename: string
  // Text, such as a calendar file, or base64 for a binary file such as a PDF.
  content: string
  contentType: string
  encoding?: "base64"
}

// What the app writes for one email: everything but who it goes to.
export type ComposedEmail = Omit<EmailMessage, "to" | "cc">

// The idempotency key is the email's own key, so a provider that accepted an
// email we then marked failed drops the retry instead of sending it twice.
export type Transport = {
  name: string
  send: (
    message: EmailMessage,
    options: { idempotencyKey: string }
  ) => Promise<{ id: string }>
}

export type FakeTransport = Transport & { sent: EmailMessage[] }

// One email's line in the email log. The kind names the app's template.
export type EmailEntry = {
  to: string
  cc?: string[]
  kind: string
  projectId?: string
  recordId?: string
  key: string
  // Keeps what was sent on the row, for a tool that shows the email again.
  keepCopy?: boolean
  // Refuses one more of this kind to this address, before anything is written.
  atMost?: EmailLimit
}

// So many emails in the last so many minutes. One that failed does not count.
export type EmailLimit = { emails: number; minutes: number }

export type EmailLogRow = typeof emailLog.$inferSelect

// Where an app's emails go: Resend with its key, or, without one, the fake
// that sends nothing, except in production, where every send fails.
export type EmailSettings = { resendApiKey?: string; production: boolean }

const recipient = z.email()

function address(value: string): string {
  const parsed = recipient.safeParse(value)

  if (!parsed.success) {
    throw new EngineError("INVALID_INPUT", `${value} is not an email address`)
  }

  return parsed.data
}

// Records what would have been sent, and sends nothing.
export function createFakeTransport(): FakeTransport {
  const sent: EmailMessage[] = []

  return {
    name: "fake",
    sent,
    send: async (message) => {
      sent.push(message)

      return { id: `fake-${randomUUID()}` }
    },
  }
}

const RESEND = "resend"

function createResendTransport(apiKey: string): Transport {
  const resend = new Resend(apiKey)

  return {
    name: RESEND,
    send: async (message, options) => {
      const { data, error } = await resend.emails.send(
        {
          ...message,
          // Resend reads a string as base64, so the file goes as bytes.
          attachments: message.attachments?.map((file) => ({
            filename: file.filename,
            content: Buffer.from(file.content, file.encoding ?? "utf8"),
            contentType: file.contentType,
          })),
        },
        options
      )

      if (error || !data) {
        throw new Error(error?.message ?? "Resend returned no message ID")
      }

      return { id: data.id }
    },
  }
}

// Local development and tests have no Resend key, so they share one fake and
// never send a real email.
const localTransport = createFakeTransport()

// Production with no key is a setup mistake. Every send fails, so the rows
// show it and can be sent again once the key is set.
const missingKeyTransport: Transport = {
  name: "missing-key",
  send: async () => {
    throw new Error("RESEND_API_KEY is not set")
  },
}

// Domains kept for testing (RFC 2606, RFC 6761). No inbox can exist there, so
// an email to one is never handed to the real provider. Seed people and the
// browser tests use them, so a real key in local settings sends nothing.
const reservedDomain =
  /(\.(test|example|invalid|localhost)|@example\.(com|net|org))$/i

export function isReservedAddress(address: string) {
  return reservedDomain.test(address)
}

export function transportFor(settings: EmailSettings): Transport {
  if (settings.resendApiKey) {
    return createResendTransport(settings.resendApiKey)
  }

  return settings.production ? missingKeyTransport : localTransport
}

// The key makes a retry safe: a key already sent returns its row and sends
// nothing, and a key that failed is sent again on the same row. A failure to
// send never throws, so the action that asked for the email still succeeds:
// that includes `compose`, which writes the email and may throw. Only a bad
// address, and one email more than `atMost`, are refused, before anything is
// written.
export async function sendEmail(
  database: Database,
  entry: EmailEntry,
  compose: () => ComposedEmail,
  transport: Transport
): Promise<EmailLogRow> {
  const to = address(entry.to)
  const cc = (entry.cc ?? []).map(address)

  const created = await logEmail(database, entry, to)

  const row = created ?? (await claimFailed(database, entry.key))

  if (!row) {
    const [existing] = await database
      .select()
      .from(emailLog)
      .where(eq(emailLog.key, entry.key))

    return existing
  }

  try {
    const email = compose()

    const chosen =
      transport.name === RESEND && isReservedAddress(to)
        ? localTransport
        : transport

    const { id } = await chosen.send(
      { ...email, to, ...(cc.length > 0 && { cc }) },
      { idempotencyKey: entry.key }
    )

    return await finish(database, row.id, {
      status: "sent",
      messageId: id,
      error: null,
      ...(entry.keepCopy && {
        copy: {
          to,
          cc,
          subject: email.subject,
          text: email.text,
          attachments: (email.attachments ?? []).map((file) => file.filename),
        },
      }),
    })
  } catch (error) {
    return await finish(database, row.id, {
      status: "failed",
      error: error instanceof Error ? error.message : String(error),
    })
  }
}

// What became of a sent email, as the delivery check reads it. Sent means no
// final answer yet.
export type Delivery = "sent" | "delivered" | "bounced" | "complained"

export type DeliveryLookup = {
  name: string
  status: (messageId: string) => Promise<Delivery>
}

// Resend gives the last thing that happened to an email. Opened and clicked
// come after delivery. An email that could not reach the address counts as a
// bounce, so the person who sent it can correct it.
export function deliveryOf(lastEvent: string): Delivery {
  switch (lastEvent) {
    case "delivered":
    case "opened":
    case "clicked":
      return "delivered"
    case "bounced":
    case "suppressed":
    case "failed":
    case "canceled":
      return "bounced"
    case "complained":
      return "complained"
    default:
      return "sent"
  }
}

function createResendLookup(apiKey: string): DeliveryLookup {
  const resend = new Resend(apiKey)

  return {
    name: "resend",
    status: async (messageId) => {
      const { data, error } = await resend.emails.get(messageId)

      if (error || !data) {
        throw new Error(error?.message ?? "Resend returned no email")
      }

      return deliveryOf(data.last_event)
    },
  }
}

// Local development sends nothing, so every email counts as delivered and the
// steps after it go on.
const localLookup: DeliveryLookup = {
  name: "fake",
  status: async () => "delivered",
}

// Production with no key has no answer, so its emails stay at sent.
const missingKeyLookup: DeliveryLookup = {
  name: "missing-key",
  status: async () => {
    throw new Error("RESEND_API_KEY is not set")
  },
}

export function lookupFor(settings: EmailSettings): DeliveryLookup {
  if (settings.resendApiKey) {
    return createResendLookup(settings.resendApiKey)
  }

  return settings.production ? missingKeyLookup : localLookup
}

// Writes the row of a new email, or nothing when its key is there already. With `atMost`
// it counts and writes under one lock.
async function logEmail(
  database: Database,
  { kind, projectId, recordId, key, atMost }: EmailEntry,
  to: string
) {
  const insertWith = async (connection: Pick<Database, "insert">) => {
    const [row] = await connection
      .insert(emailLog)
      .values({ recipient: to, kind, projectId, recordId, key })
      .onConflictDoNothing({ target: emailLog.key })
      .returning()

    return row
  }

  if (!atMost) {
    return insertWith(database)
  }

  return database.transaction(async (transaction) => {
    // One at a time for each address, so several asks at the same moment are
    // counted too. The lock goes before the email is sent.
    await transaction.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${`email:${kind}:${to}`}, 0))`
    )

    const [sent] = await transaction
      .select({ emails: count() })
      .from(emailLog)
      .where(
        and(
          eq(emailLog.recipient, to),
          eq(emailLog.kind, kind),
          ne(emailLog.status, "failed"),
          gt(
            emailLog.createdAt,
            sql`now() - make_interval(mins => ${atMost.minutes})`
          )
        )
      )

    if (sent!.emails >= atMost.emails) {
      throw new EngineError(
        "LIMIT_EXCEEDED",
        `At most ${atMost.emails} emails of this kind in ${atMost.minutes} minutes`
      )
    }

    return insertWith(transaction)
  })
}

// Moves a failed row back to queued, so only one retry sends it.
async function claimFailed(database: Database, key: string) {
  const [row] = await database
    .update(emailLog)
    .set({ status: "queued", error: null, updatedAt: new Date() })
    .where(and(eq(emailLog.key, key), eq(emailLog.status, "failed")))
    .returning()

  return row
}

async function finish(
  database: Database,
  id: string,
  values: Pick<Partial<EmailLogRow>, "status" | "messageId" | "error" | "copy">
) {
  const [row] = await database
    .update(emailLog)
    .set({ ...values, updatedAt: new Date() })
    .where(eq(emailLog.id, id))
    .returning()

  return row
}
