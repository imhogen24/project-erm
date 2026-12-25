import {
  createAuth as createSharedAuth,
  type Auth,
} from "@imhogen/engine/auth/auth"
import type { Transport } from "@imhogen/engine/email"

import type { Database } from "@/db"
import { NAME_RULES } from "@/lib/auth-page"
import { sendEmail } from "@/server/email/email"
import { verifyEmail } from "@/server/email/templates/verify-email"

export type { Auth }

export type AuthConfig = {
  secret: string
  baseURL: string
  // Tests pass a fake. Otherwise the transport the environment sets.
  transport?: Transport
  // Keeps the confirm email sending after sign-up has answered.
  runAfterAnswer?: (task: Promise<unknown>) => void
}

// The shared auth with Academy's confirm-email message and its rule for a
// name. Everyone who signs up gets the account type "client", which here means
// "signed up by themselves" and gives no access; "staff" is IMHOGEN's own.
export function createAuth(database: Database, config: AuthConfig): Auth {
  return createSharedAuth(database, {
    secret: config.secret,
    baseURL: config.baseURL,
    nameRules: NAME_RULES,
    runAfterAnswer: config.runAfterAnswer,
    sendConfirmEmail: ({ to, name, link, key }) =>
      sendEmail(
        database,
        { to, kind: "verify_email", key },
        () => verifyEmail({ name, link }),
        config.transport
      ),
  })
}
