import { createHmac, randomBytes } from "node:crypto"

import { createEmailVerificationToken } from "better-auth/api"
import { verifyJWT } from "better-auth/crypto"
import { and, eq, gt } from "drizzle-orm"
import { z } from "zod"

import type { Database } from "../db"
import { accessLog, accounts, people, verifications } from "../db/schema"

// Until an email is confirmed, nobody knows whose it is: anyone can sign up
// with an address that is not theirs. So:
// - A sign-up that waits for its email is replaced by the next one for the same
//   address, and a confirm link works only for the sign-up it was sent for.
// - The link confirms the waiting password only in the browser that signed up.
//   In any other, the person chooses a password first, so nobody else's ever
//   works on their account.

const passwordOf = (personId: string) =>
  and(eq(accounts.personId, personId), eq(accounts.providerId, "credential"))

const markOf = (secret: string, value: string) =>
  createHmac("sha256", secret).update(value).digest("hex")

async function storedPasswordOf(database: Database, personId: string) {
  const [account] = await database
    .select({ password: accounts.password })
    .from(accounts)
    .where(passwordOf(personId))

  return account?.password ?? undefined
}

// Better-Auth's link, with a token that also names the waiting password.
export async function markedLink(
  database: Database,
  secret: string,
  person: { id: string; email: string },
  link: string
) {
  const password = await storedPasswordOf(database, person.id)

  // Names the password without giving it away. Every stored password is
  // salted, so signing up again changes it even with the same one.
  const signUp = password && markOf(secret, password)

  const token = await createEmailVerificationToken(
    secret,
    person.email,
    undefined,
    undefined,
    { signUp }
  )

  const marked = new URL(link)

  marked.searchParams.set("token", token)

  return marked.toString()
}

const linkToken = z.object({
  email: z.string(),
  // Left out of a link sent before links named their sign-up.
  signUp: z.string().optional(),
})

export type ConfirmLink =
  // The sign-up it was sent for still waits.
  | {
      state: "waiting"
      person: { id: string; name: string; email: string }
      password: string
    }
  // A later sign-up for the address took its place.
  | { state: "replaced" }
  // Expired or made up, or its account is gone.
  | { state: "unreadable" }
  // Nothing waits for it: the email is confirmed already.
  | { state: "none" }

export async function readConfirmLink(
  database: Database,
  secret: string,
  token: string
): Promise<ConfirmLink> {
  const read = linkToken.safeParse(await verifyJWT(token, secret))

  if (!read.success) {
    return { state: "unreadable" }
  }

  const [found] = await database
    .select({
      person: { id: people.id, name: people.name, email: people.email },
      emailVerified: people.emailVerified,
    })
    .from(people)
    .where(eq(people.email, read.data.email))

  if (!found) {
    return { state: "unreadable" }
  }

  const { person, emailVerified } = found

  const password = emailVerified
    ? undefined
    : await storedPasswordOf(database, person.id)

  if (!password) {
    return { state: "none" }
  }

  const { signUp } = read.data

  return signUp !== undefined && signUp !== markOf(secret, password)
    ? { state: "replaced" }
    : { state: "waiting", person, password }
}

// How long a browser counts as the one that signed up.
export const BROWSER_KEY_SECONDS = 7 * 24 * 60 * 60

// A secret only the browser that signs up is given, in a cookie.
export const newBrowserKey = () => randomBytes(32).toString("base64url")

const browserOf = (personId: string) => `sign_up_browser:${personId}`

// Tied to the stored password, so a browser counts only for its own sign-up,
// never for another one waiting for the same address.
const browserMark = (secret: string, browserKey: string, password: string) =>
  markOf(secret, `${browserKey}:${password}`)

export async function rememberBrowser(
  database: Pick<Database, "insert">,
  secret: string,
  signUp: { personId: string; storedPassword: string; browserKey: string }
) {
  await database.insert(verifications).values({
    identifier: browserOf(signUp.personId),
    value: browserMark(secret, signUp.browserKey, signUp.storedPassword),
    expiresAt: new Date(Date.now() + BROWSER_KEY_SECONDS * 1000),
  })
}

export async function forgetBrowser(
  database: Pick<Database, "delete">,
  personId: string
) {
  await database
    .delete(verifications)
    .where(eq(verifications.identifier, browserOf(personId)))
}

export async function isBrowserOf(
  database: Database,
  secret: string,
  link: Extract<ConfirmLink, { state: "waiting" }>,
  browserKey: string
) {
  const [found] = await database
    .select({ id: verifications.id })
    .from(verifications)
    .where(
      and(
        eq(verifications.identifier, browserOf(link.person.id)),
        eq(verifications.value, browserMark(secret, browserKey, link.password)),
        gt(verifications.expiresAt, new Date())
      )
    )

  return found !== undefined
}

// Confirms the email of a waiting sign-up: as it is, or with the name and
// password its owner chose in place of the waiting ones. Returns nothing, and changes nothing, when the sign-up the
// link was read for no longer waits.
export async function confirmWaitingSignUp(
  database: Database,
  link: Extract<ConfirmLink, { state: "waiting" }>,
  chosen?: { name: string; storedPassword: string }
) {
  const personId = link.person.id

  return database.transaction(async (transaction) => {
    // Locked and checked again, in case it was confirmed or replaced meanwhile.
    // Without the lock, a sign-up that replaces it at this moment would be
    // confirmed in its place.
    const [person] = await transaction
      .select({ id: people.id })
      .from(people)
      .innerJoin(accounts, eq(accounts.personId, people.id))
      .where(
        and(
          eq(people.id, personId),
          eq(people.emailVerified, false),
          passwordOf(personId),
          eq(accounts.password, link.password)
        )
      )
      .for("update")

    if (!person) {
      return undefined
    }

    const updatedAt = new Date()

    await transaction
      .update(people)
      .set({ name: chosen?.name, emailVerified: true, updatedAt })
      .where(eq(people.id, personId))

    if (chosen) {
      await transaction
        .update(accounts)
        .set({ password: chosen.storedPassword, updatedAt })
        .where(passwordOf(personId))
    }

    await forgetBrowser(transaction, personId)

    return person
  })
}

// Puts a new sign-up in the place of the one waiting for the same address, and
// returns its person. Returns nothing, and changes nothing, when the email is
// confirmed or the person has no password, such as the system person.
export async function replaceWaitingSignUp(
  database: Database,
  secret: string,
  signUp: {
    email: string
    name: string
    storedPassword: string
    browserKey: string
  }
) {
  return database.transaction(async (transaction) => {
    // Checked again on the row itself, in case the email is being confirmed.
    const [person] = await transaction
      .select({ id: people.id, email: people.email })
      .from(people)
      .innerJoin(accounts, eq(accounts.personId, people.id))
      .where(
        and(
          eq(people.email, signUp.email),
          eq(people.emailVerified, false),
          eq(accounts.providerId, "credential")
        )
      )
      .for("update", { of: people })

    if (!person) {
      return undefined
    }

    const updatedAt = new Date()

    await transaction
      .update(people)
      .set({ name: signUp.name, updatedAt })
      .where(eq(people.id, person.id))

    await transaction
      .update(accounts)
      .set({ password: signUp.storedPassword, updatedAt })
      .where(passwordOf(person.id))

    await forgetBrowser(transaction, person.id)
    await rememberBrowser(transaction, secret, {
      personId: person.id,
      ...signUp,
    })

    await transaction.insert(accessLog).values({
      actorId: person.id,
      action: "signed_up",
      personId: person.id,
      email: person.email,
    })

    return { ...person, name: signUp.name }
  })
}
