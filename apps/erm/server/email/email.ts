import {
  lookupFor,
  sendEmail as sendLoggedEmail,
  transportFor,
  type DeliveryLookup,
  type EmailLogRow,
  type Transport,
} from "@imhogen/engine/email"

import type { Database } from "@imhogen/engine/db"
import { env, requireEnv } from "@/env"

import { renderEmail, type EmailDataByKind, type EmailKind } from "./templates"

export {
  createFakeTransport,
  deliveryOf,
  isReservedAddress,
  type Delivery,
  type DeliveryLookup,
  type EmailAttachment,
  type EmailLogRow,
  type EmailMessage,
  type FakeTransport,
  type Transport,
} from "@imhogen/engine/email"

export type EmailInput<K extends EmailKind> = {
  to: string
  cc?: string[]
  kind: K
  data: EmailDataByKind[K]
  projectId?: string
  recordId?: string
  key: string
  // Keeps what was sent on the row, for a tool that shows the email again.
  keepCopy?: boolean
}

function settings() {
  return {
    resendApiKey: env.RESEND_API_KEY,
    production: env.VERCEL_ENV === "production",
  }
}

export function getTransport(): Transport {
  return transportFor(settings())
}

export function getLookup(): DeliveryLookup {
  return lookupFor(settings())
}

// Sends one of the ERM's emails from its noreply address and logs it. A
// retry with the same key never sends twice (@imhogen/engine/email).
export function sendEmail<K extends EmailKind>(
  database: Database,
  input: EmailInput<K>,
  transport: Transport = getTransport()
): Promise<EmailLogRow> {
  const { data, ...entry } = input

  return sendLoggedEmail(
    database,
    entry,
    () => {
      const email = renderEmail(input.kind, data)

      return { from: requireEnv("EMAIL_FROM"), ...email }
    },
    transport
  )
}
