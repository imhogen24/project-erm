import { randomUUID } from "node:crypto"

import {
  createAuth as createSharedAuth,
  type Auth,
} from "@imhogen/engine/auth/auth"
import type { Transport } from "@imhogen/engine/email"

import type { Database } from "@/db"
import { rateLimits } from "@/db/schema"
import {
  FORGOT_PASSWORD_PATH,
  NAME_RULES,
  RESET_PASSWORD_PATH,
} from "@/lib/auth-page"
import { sendEmail } from "@/server/email/email"
import { passwordChanged } from "@/server/email/templates/password-changed"
import { passwordReset } from "@/server/email/templates/password-reset"
import { verifyEmail } from "@/server/email/templates/verify-email"

export type { Auth }

export type AuthConfig = {
  secret: string
  baseURL: string
  // Tests pass a fake. Otherwise the transport the environment sets.
  transport?: Transport
  // Keeps an email sending after the answer to signing up or a forgotten password has gone.
  runAfterAnswer?: (task: Promise<unknown>) => void
  // Whether requests are counted and refused. Left out, only in production, as the browser
  // tests sign in hundreds of times from one address.
  limitsRequests?: boolean
}

// From one network address: 10 in 10 minutes, for each of the two.
const TEN_IN_TEN_MINUTES = { window: 10 * 60, max: 10 }

// The shared auth with Academy's confirm-email message and its rule for a
// name. Everyone who signs up gets the account type "client", which here means
// "signed up by themselves" and gives no access; "staff" is IMHOGEN's own.
export function createAuth(database: Database, config: AuthConfig): Auth {
  // Always at the app's own address, whatever a request says.
  const pageAt = (path: string) => new URL(path, config.baseURL)

  return createSharedAuth(database, {
    secret: config.secret,
    baseURL: config.baseURL,
    nameRules: NAME_RULES,
    runAfterAnswer: config.runAfterAnswer,
    sendConfirmEmail: ({ to, name, link, key, atMost }) =>
      sendEmail(
        database,
        { to, kind: "verify_email", key, atMost },
        () => verifyEmail({ name, link }),
        config.transport
      ),
    passwordReset: {
      sendResetEmail: ({ to, name, token, key, atMost }) => {
        const link = pageAt(RESET_PASSWORD_PATH)

        link.searchParams.set("token", token)

        return sendEmail(
          database,
          { to, kind: "password_reset", key, atMost },
          () => passwordReset({ name, link: link.toString() }),
          config.transport
        )
      },
      afterPasswordChanged: ({ id, name, email }) =>
        sendEmail(
          database,
          {
            to: email,
            kind: "password_changed",
            key: `password_changed:${id}:${randomUUID()}`,
          },
          () =>
            passwordChanged({
              name,
              link: pageAt(FORGOT_PASSWORD_PATH).toString(),
            }),
          config.transport
        ),
    },
    requestLimits: {
      table: rateLimits,
      enabled: config.limitsRequests,
      rules: {
        "/request-password-reset": TEN_IN_TEN_MINUTES,
        "/reset-password": TEN_IN_TEN_MINUTES,
      },
    },
  })
}
