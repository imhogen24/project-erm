import {
  sendEmail as sendLoggedEmail,
  transportFor,
  type ComposedEmail,
  type EmailEntry,
  type EmailLogRow,
  type Transport,
} from "@imhogen/engine/email"

import type { Database } from "@imhogen/engine/db"
import { env, requireEnv } from "@/env"

export function getTransport(): Transport {
  return transportFor({
    resendApiKey: env.RESEND_API_KEY,
    production: env.VERCEL_ENV === "production",
  })
}

// Sends one of Academy's emails from its noreply address and logs it. `write`
// gives the email's text. A retry with the same key never sends twice
// (@imhogen/engine/email).
export function sendEmail(
  database: Database,
  entry: EmailEntry,
  write: () => Omit<ComposedEmail, "from">,
  transport: Transport = getTransport()
): Promise<EmailLogRow> {
  return sendLoggedEmail(
    database,
    entry,
    () => ({ from: requireEnv("EMAIL_FROM"), ...write() }),
    transport
  )
}
