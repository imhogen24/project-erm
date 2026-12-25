import type { Database } from "@/db"
import { attachRequests } from "@/server/accounts/accounts"
import { sendEmail, type Transport } from "@/server/email/email"
import {
  createAuth as createSharedAuth,
  type Auth,
} from "@imhogen/engine/auth/auth"

export type { Auth }

export type AuthConfig = {
  secret: string
  baseURL: string
  // Tests pass a fake. Otherwise the transport the environment sets.
  transport?: Transport
}

// The shared auth with the ERM's confirm-email message. Confirming an email
// puts the client on the website requests made with it.
export function createAuth(database: Database, config: AuthConfig): Auth {
  return createSharedAuth(database, {
    secret: config.secret,
    baseURL: config.baseURL,
    sendConfirmEmail: ({ to, name, link, key }) =>
      sendEmail(
        database,
        { to, kind: "verify_email", data: { name, link }, key },
        config.transport
      ),
    afterEmailConfirmed: async (personId) => {
      await attachRequests(database, personId)
    },
  })
}
