import { z } from "zod"

import type { EmailLimit } from "../email/send"
import type { Auth } from "./auth"

// Choosing a new password by a link in an email. Better-Auth makes, checks and
// uses up the link; the rest of what Academy asks for is here and in auth.ts.

// How Better-Auth names the row of a reset link in `verifications`, before the
// token.
export const RESET_LINK = "reset-password:"

export const RESET_LINK_MINUTES = 30

// In silence, since a refusal would tell who has an account. It looks back as
// long as a link works, so an unused one is still in the inbox.
export const RESET_LINKS_AT_MOST: EmailLimit = {
  emails: 3,
  minutes: RESET_LINK_MINUTES,
}

// Better-Auth's address for asking for a link.
const ASK = "/request-password-reset"

// Drops every other key.
const asked = z.object({ email: z.string() })

// A request for a link with nothing but its email. Better-Auth would refuse one
// that names a website to go on to, and every link leads to the app's own page
// whatever was asked for. Returns nothing for any other request.
export async function askWithEmailAlone(request: Request) {
  const { origin, pathname } = new URL(request.url)

  if (request.method !== "POST" || !pathname.endsWith(ASK)) {
    return undefined
  }

  const body = asked.safeParse(
    await request
      .clone()
      .json()
      .catch(() => undefined)
  )

  // Better-Auth says what is wrong with it.
  if (!body.success) {
    return undefined
  }

  const headers = new Headers(request.headers)

  // The body is shorter now.
  headers.delete("content-length")

  return {
    request: new Request(`${origin}${pathname}`, {
      method: "POST",
      headers,
      body: JSON.stringify(body.data),
    }),
  }
}

// Whose password a reset link changes, or nothing when it is too old, used or
// made up. Reading never uses it up, as email scanners open links too.
export async function readResetLink(
  auth: Auth,
  token: string
): Promise<{ email: string } | undefined> {
  const { internalAdapter } = await auth.$context

  const link = await internalAdapter.findVerificationValue(
    `${RESET_LINK}${token}`
  )

  if (!link || link.expiresAt <= new Date()) {
    return undefined
  }

  const person = await internalAdapter.findUserById(link.value)

  return person ? { email: person.email } : undefined
}
