import { randomUUID } from "node:crypto"

import { expect, type Page } from "@playwright/test"
import { createEmailVerificationToken } from "better-auth/api"
import { hashPassword } from "better-auth/crypto"
import { eq } from "drizzle-orm"

import { createDatabase, type Database } from "@/db"
import { accounts, people } from "@/db/schema"

export const PASSWORD = "correct-horse-battery"

// Each helper opens its own connection and closes it, so a test never holds one
// while the browser runs. Emails are random, so tests never collide and can be
// run again against the same dev database.
async function withDatabase<T>(run: (database: Database) => Promise<T>) {
  const url = process.env.DATABASE_URL

  if (!url) {
    throw new Error("DATABASE_URL is not set. Run with `bun run test:e2e`.")
  }

  const database = createDatabase(url)

  try {
    return await run(database)
  } finally {
    await database.pool.end()
  }
}

// On example.com, which no inbox can have: the server never hands these emails
// to the real provider.
export function newEmail() {
  return `${randomUUID()}@example.com`
}

// Someone whose email is already confirmed.
export async function makePerson(name = "Yaw Frimpong") {
  const email = newEmail()

  await withDatabase(async (database) => {
    const [person] = await database
      .insert(people)
      .values({ name, email, emailVerified: true, accountType: "client" })
      .returning({ id: people.id })

    await database.insert(accounts).values({
      personId: person!.id,
      accountId: person!.id,
      providerId: "credential",
      password: await hashPassword(PASSWORD),
    })
  })

  return { name, email }
}

export async function accountOf(email: string) {
  return withDatabase(async (database) => {
    const [person] = await database
      .select({
        name: people.name,
        accountType: people.accountType,
        emailVerified: people.emailVerified,
      })
      .from(people)
      .where(eq(people.email, email))

    return person
  })
}

// The link in the confirm-email message. It is never stored, and a test never
// reads a real inbox, so the test signs the same token the server would.
// `lastsSeconds` below zero makes one that has expired.
export async function confirmLink(email: string, lastsSeconds?: number) {
  const secret = process.env.BETTER_AUTH_SECRET

  if (!secret) {
    throw new Error(
      "BETTER_AUTH_SECRET is not set. Run with `bun run test:e2e`."
    )
  }

  const token = await createEmailVerificationToken(
    secret,
    email,
    undefined,
    lastsSeconds
  )

  return `/api/auth/verify-email?token=${token}&callbackURL=%2F`
}

export async function fillSignIn(page: Page, email: string, password: string) {
  await page.getByLabel("Email").fill(email)
  await page.getByLabel("Password").fill(password)
  await page.getByRole("button", { name: "Sign in" }).click()
}

export async function signIn(page: Page, email: string) {
  await page.goto("/sign-in")
  await fillSignIn(page, email, PASSWORD)
  await expect(
    page.getByRole("heading", { name: "Your projects", level: 1 })
  ).toBeVisible({ timeout: 30_000 })
}

export function sidewaysScroll(page: Page) {
  return page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth
  )
}
