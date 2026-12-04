import { eq, inArray } from "drizzle-orm"
import { z } from "zod"

import type { Database } from "@/db"
import { files, people } from "@/db/schema"
import { fileIdOf } from "@/lib/file-reference"
import {
  NEGOTIATION_INVITE,
  PROPOSED_WHEN,
  inviteSubjectFor,
} from "@/lib/negotiation-invite"
import { PAYMENT_RECEIPT, receiptSubjectFor } from "@/lib/payment-receipt"
import type { Attachment, ClientEmail } from "@/lib/client-email"
import type { PreviewStates } from "@/lib/pdf-preview"
import { fillText, type Fills } from "@/lib/placeholders"
import {
  SIGNATURE_CONTRACT,
  signatureSubjectFor,
} from "@/lib/signature-contract"
import type { FormValues, ToolDefinition } from "@/lib/tool-definition"
import { TRANSMITTAL } from "@/lib/transmittal"
import { TRANSMITTED_INVOICE } from "@/lib/transmitted-invoice"
import { ACKNOWLEDGEMENT } from "@/server/acknowledgement/acknowledgement"

type Reader = Pick<Database, "select">

// When an email went: a date and a time field, or one field with the full
// time, such as D2.11's dispatchedAt.
type SentAt = { date: string; time?: string } | { at: string }

type Spec = {
  body: string
  sent: SentAt
  // Brackets in the body the send fills in, such as D2.8's meeting time.
  fills?: (values: FormValues) => Fills
  // The subject, when the tool keeps none as a field.
  subject?: (values: FormValues, projectName: string) => string
  // Short answers the client acts on, such as a payment due date, by field.
  facts?: string[]
  // The files that went with the email, by field.
  attachments?: string[]
  // Fields the client still answers below the email, such as D2.11's
  // signatures.
  keep?: string[]
}

const text = z.string().trim().catch("")

// The emails IMHOGEN sends the client, as the client reads them: the email
// itself, not the sheet the staff fill in to send it.
const specs = new Map<string, Spec>([
  [
    ACKNOWLEDGEMENT,
    {
      body: "body",
      sent: { date: "dateSent", time: "timeSent" },
    },
  ],
  [
    TRANSMITTAL,
    {
      body: "script",
      sent: { date: "dateSent", time: "timeSent" },
      facts: ["quoteExpiry"],
      attachments: ["fileAttached"],
    },
  ],
  [
    NEGOTIATION_INVITE,
    {
      body: "script",
      sent: { at: "inviteSentAt" },
      fills: (values) => ({ [PROPOSED_WHEN]: text.parse(values.inviteWhen) }),
      subject: (values, projectName) =>
        inviteSubjectFor(projectName, text.parse(values.requestId)),
      facts: ["proposedDate", "meetingTime", "platform", "meetingLink"],
    },
  ],
  [
    SIGNATURE_CONTRACT,
    {
      body: "script",
      sent: { at: "dispatchedAt" },
      subject: (_, projectName) => signatureSubjectFor(projectName),
      attachments: ["finalContract"],
      keep: ["signatories", "clientSignature", "heSignature"],
    },
  ],
  [
    TRANSMITTED_INVOICE,
    {
      body: "script",
      sent: { date: "dateSent", time: "timeSent" },
      facts: ["paymentDueDate"],
      attachments: ["fileAttached"],
    },
  ],
  [
    PAYMENT_RECEIPT,
    {
      body: "script",
      sent: { date: "dateIssued", time: "timeSent" },
      subject: (values, projectName) =>
        receiptSubjectFor(text.parse(values.receiptNumber), projectName),
      facts: ["receiptNumber", "paymentMethod", "amountReceived"],
      attachments: ["paidAgainstInvoice"],
    },
  ],
])

export function isClientEmail(toolId: string): boolean {
  return specs.has(toolId)
}

// The fields the client still answers below the email.
export function keptFields(toolId: string): string[] {
  return specs.get(toolId)?.keep ?? []
}

// Every time is UTC, also Ghana's local time (as the document control).
const day = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
})

const dayAndTime = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "UTC",
})

const money = new Intl.NumberFormat("en-GB", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

const isoDate = /^\d{4}-\d{2}-\d{2}$/

function dateText(value: string) {
  return isoDate.test(value)
    ? day.format(new Date(`${value}T00:00:00Z`))
    : value
}

function sentAtOf(sent: SentAt, values: FormValues): string | null {
  if ("at" in sent) {
    const at = Date.parse(text.parse(values[sent.at]))

    return Number.isNaN(at) ? null : dayAndTime.format(at)
  }

  const date = text.parse(values[sent.date])

  if (!date) {
    return null
  }

  const time = sent.time ? text.parse(values[sent.time]) : ""

  return time ? `${dateText(date)}, ${time}` : dateText(date)
}

function factValue(
  field: ToolDefinition["fields"][number],
  values: FormValues
) {
  const value = values[field.key]

  if (field.type === "currency") {
    const amount = z.coerce.number().safeParse(value)

    return amount.success ? money.format(amount.data) : ""
  }

  const shown = text.parse(value)

  return field.type === "date" ? dateText(shown) : shown
}

// The sender by name: Sent By, which holds a name or an address, else the
// person who prepared the email.
async function senderOf(
  database: Reader,
  sentBy: string,
  preparedBy: string | null
) {
  if (!sentBy) {
    return preparedBy
  }

  if (!z.email().safeParse(sentBy).success) {
    return sentBy
  }

  const [person] = await database
    .select({ name: people.name })
    .from(people)
    .where(eq(people.email, sentBy))
    .limit(1)

  return person?.name ?? preparedBy
}

// The tool's email as the client got it, or null while it has not been sent.
// `extra` are files kept outside the tool's fields, such as D3.9's receipt.
export async function clientEmailOf(
  database: Reader,
  input: {
    tool: ToolDefinition
    values: FormValues
    projectName: string
    preparedBy: string | null
    previews: PreviewStates
    recordId: string | undefined
    extra?: Attachment[]
  }
): Promise<ClientEmail | null> {
  const spec = specs.get(input.tool.id)

  const sentAt = spec ? sentAtOf(spec.sent, input.values) : null

  if (!spec || !sentAt) {
    return null
  }

  const fieldOf = (key: string) =>
    input.tool.fields.find((field) => field.key === key)

  const facts = (spec.facts ?? []).flatMap((key) => {
    const field = fieldOf(key)
    const value = field ? factValue(field, input.values) : ""

    return field && value ? [{ label: field.label, value }] : []
  })

  // An uploaded file, such as D2.11's contract, is named from its upload.
  const uploads = (spec.attachments ?? []).flatMap((key) => {
    const id = fileIdOf(text.parse(input.values[key]))

    return id ? [{ key, id }] : []
  })

  const names = new Map(
    uploads.length === 0
      ? []
      : (
          await database
            .select({ id: files.id, name: files.name })
            .from(files)
            .where(
              inArray(
                files.id,
                uploads.map((upload) => upload.id)
              )
            )
        ).map((file) => [file.id, file.name])
  )

  const attachments = (spec.attachments ?? []).flatMap((key): Attachment[] => {
    const label = fieldOf(key)?.label ?? key
    const preview = input.previews[key]

    if (preview?.status === "ready") {
      return [
        {
          label,
          name: preview.name,
          href: preview.href,
          downloadHref: `${preview.href}${preview.href.includes("?") ? "&" : "?"}download=1`,
        },
      ]
    }

    const upload = uploads.find((each) => each.key === key)

    if (upload && input.recordId) {
      const href = `/api/files/${input.recordId}?ref=${encodeURIComponent(text.parse(input.values[key]))}`

      return [
        {
          label,
          name: names.get(upload.id) ?? label,
          href,
          downloadHref: href,
        },
      ]
    }

    return []
  })

  return {
    subject:
      text.parse(input.values.subject) ||
      spec.subject?.(input.values, input.projectName) ||
      input.tool.name,
    from: await senderOf(
      database,
      text.parse(input.values.sentBy),
      input.preparedBy
    ),
    sentAt,
    body: fillText(
      text.parse(input.values[spec.body]),
      spec.fills?.(input.values) ?? {}
    ),
    facts,
    attachments: [...(input.extra ?? []), ...attachments],
  }
}
