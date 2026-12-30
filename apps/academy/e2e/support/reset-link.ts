import { createFakeTransport } from "@imhogen/engine/email"
import { eq } from "drizzle-orm"

import { verifications } from "@/db/schema"
import { createAuth } from "@/server/auth/auth"

import { withDatabase } from "./data"

// The link of a "Choose a new password" email, as a path. The server keeps only a hash of its
// token, so the test asks as the page does, with a sender that keeps the email.
export async function resetLink(email: string) {
  const secret = process.env.BETTER_AUTH_SECRET

  if (!secret) {
    throw new Error(
      "BETTER_AUTH_SECRET is not set. Run with `bun run test:e2e`."
    )
  }

  const transport = createFakeTransport()

  await withDatabase((database) =>
    createAuth(database, {
      secret,
      baseURL: "http://localhost:3001",
      transport,
    }).api.requestPasswordReset({ body: { email } })
  )

  const link = transport.sent[0]?.text.match(/https?:\/\/\S+/)?.[0]

  if (!link) {
    throw new Error(`${email} was sent no link`)
  }

  const { pathname, search } = new URL(link)

  return `${pathname}${search}`
}

// Makes every reset link of this person 30 minutes older than it is.
export async function outlive(personId: string) {
  await withDatabase((database) =>
    database
      .update(verifications)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(verifications.value, personId))
  )
}
