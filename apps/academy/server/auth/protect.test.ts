import { NextRequest } from "next/server"
import { hashPassword } from "better-auth/crypto"
import { afterAll, beforeEach, describe, expect, it } from "vitest"

import { accounts, people, sessions } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import { savePersonDetails } from "@/server/accounts/save-person-details"

import { createAuth } from "./auth"
import { createProxy } from "./protect"

const database = createTestDatabase()

const auth = createAuth(database, {
  secret: "test-secret-test-secret-test-secret-123",
  baseURL: "http://localhost:3001",
})

const proxy = createProxy(auth, database)

async function sentTo(path: string, cookie = "") {
  const response = await proxy(
    new NextRequest(`http://localhost:3001${path}`, { headers: { cookie } })
  )

  const location = response.headers.get("location")

  if (!location) {
    return null
  }

  const { pathname, search } = new URL(location)

  return pathname + search
}

beforeEach(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
})

afterAll(async () => {
  await database.pool.end()
})

describe("what a signed-out person can open in Academy", () => {
  it("is the website, signing in, signing up, confirming the email and the public demo", async () => {
    for (const path of [
      "/",
      "/plans",
      "/about",
      "/faq",
      "/terms-of-service",
      "/privacy-policy",
      "/delivery-and-refund-policy",
      "/feedback",
      "/sign-in",
      "/sign-up",
      "/verify-email",
      "/forgot-password",
      "/reset-password",
      "/reset-password?token=some-token",
      "/api/auth/sign-up/email",
      "/demo",
      "/design",
      "/demo/phases/02A",
      "/demo/tools/02A-P1.6",
      "/p/sampgrater22",
      "/p/sampgrater22/pictures/some-id",
    ]) {
      expect(await sentTo(path)).toBeNull()
    }
  })

  it("shows the website to a session that ended, and nothing more", async () => {
    const { cookie } = await signedIn()

    expect(await sentTo("/", cookie)).toBe("/welcome")

    await database.delete(sessions)

    expect(await sentTo("/", cookie)).toBeNull()
    expect(await sentTo("/projects", cookie)).toBe("/sign-in")
  })

  it("is also the address Inngest calls, which carries a signature and no session", async () => {
    expect(await sentTo("/api/inngest")).toBeNull()
    expect(await sentTo("/api/inngest/more")).toBe("/sign-in")
  })

  it("is no address of a file or an upload", async () => {
    expect(await sentTo("/api/uploads")).toBe("/sign-in")
    expect(await sentTo("/api/uploads/finish")).toBe("/sign-in")
    expect(await sentTo("/api/uploadthing")).toBe("/sign-in")
    expect(await sentTo("/api/files/some-id")).toBe("/sign-in")
  })

  it("is also the address Paystack sends its messages to, whose route checks the signature", async () => {
    expect(await sentTo("/api/webhooks/payments")).toBeNull()

    for (const path of [
      "/api/webhooks",
      "/api/webhooks/payments/more",
      "/practice-payment/some-reference",
      "/practice-refund/some-reference",
      "/finance/payments",
      "/projects/some-id/closing-fee/charges/some-reference",
    ]) {
      expect(await sentTo(path)).toBe("/sign-in")
    }
  })

  it("is nothing else", async () => {
    for (const path of [
      "/welcome",
      "/nothing",
      "/sign-up/more",
      "/reset-password/some-token",
      "/invite/token",
      "/demonstration",
      "/design/more",
      "/plans/capstone-pro",
      "/terms-of-service/more",
      "/feedback/give",
      "/feedback/received",
      "/feedback/received/some-id",
      "/projects/demo",
      "/projects/some-id/portfolio",
      "/portfolio",
      "/p",
      "/pictures/some-id",
    ]) {
      expect(await sentTo(path)).toBe("/sign-in")
    }
  })
})

// Someone with a confirmed email, signed in.
async function signedIn() {
  const email = "yaw@example.com"
  const password = "correct-horse-battery"

  const [person] = await database
    .insert(people)
    .values({ name: "Yaw Frimpong", email, emailVerified: true })
    .returning()

  await database.insert(accounts).values({
    personId: person!.id,
    accountId: person!.id,
    providerId: "credential",
    password: await hashPassword(password),
  })

  const { headers } = await auth.api.signInEmail({
    body: { email, password },
    returnHeaders: true,
  })

  const cookie = headers
    .getSetCookie()
    .map((each) => each.split(";")[0])
    .join("; ")

  return { id: person!.id, cookie }
}

describe("someone signed in who has not set up their account", () => {
  it("still opens a portfolio page, which is for anyone with its link", async () => {
    const { cookie } = await signedIn()

    expect(await sentTo("/p/sampgrater22", cookie)).toBeNull()
    expect(await sentTo("/projects/some-id/portfolio", cookie)).toBe("/welcome")
  })

  it("still opens the pages of text, such as the terms, before the account is set up", async () => {
    const { cookie } = await signedIn()

    for (const path of [
      "/about",
      "/faq",
      "/terms-of-service",
      "/privacy-policy",
      "/delivery-and-refund-policy",
    ]) {
      expect(await sentTo(path, cookie), path).toBeNull()
    }
  })

  it("still opens the quotes, but no page to give or read feedback", async () => {
    const { cookie } = await signedIn()

    expect(await sentTo("/feedback", cookie)).toBeNull()
    expect(await sentTo("/feedback/give", cookie)).toBe("/welcome")
    expect(await sentTo("/feedback/received", cookie)).toBe("/welcome")
  })

  it("still opens the family of parts, which is for anyone who knows its address", async () => {
    const { cookie } = await signedIn()

    expect(await sentTo("/design", cookie)).toBeNull()
  })

  it("is sent to the form from every page, but not from signing out, a confirm link or a reset link", async () => {
    const { cookie } = await signedIn()

    for (const path of [
      "/",
      "/nothing",
      "/w/some-id",
      "/sign-in",
      "/sign-up",
      "/verify-email",
      "/forgot-password",
      "/forgot-password?token=some-token",
      "/reset-password",
      "/demo",
      "/demo/tools/02A-P1.6",
    ]) {
      expect(await sentTo(path, cookie)).toBe("/welcome")
    }

    for (const path of [
      "/welcome",
      "/welcome?as=lecturer",
      "/api/auth/sign-out",
      "/verify-email?token=another-account",
      "/reset-password?token=another-account",
    ]) {
      expect(await sentTo(path, cookie)).toBeNull()
    }
  })

  it("keeps the answer a link of the public website came with, and no other", async () => {
    const { cookie } = await signedIn()

    for (const [path, form] of [
      ["/sign-up?as=lecturer", "/welcome?as=lecturer"],
      ["/sign-up?as=student", "/welcome?as=student"],
      ["/sign-up?as=admin", "/welcome"],
      ["/sign-up?as=lecturer&as=student", "/welcome"],
      ["/sign-up?as=lecturer&next=/w/some-id", "/welcome?as=lecturer"],
    ] as const) {
      expect(await sentTo(path, cookie)).toBe(form)
    }
  })

  it("goes anywhere once it is filled in", async () => {
    const { id, cookie } = await signedIn()

    await savePersonDetails({
      ctx: { database, actor: id },
      input: {
        persona: "student",
        phone: "+233241234567",
        university: "KNUST",
        department: "Mechanical",
      },
    })

    for (const path of [
      "/",
      "/nothing",
      "/sign-in",
      "/forgot-password",
      "/reset-password",
      "/reset-password?token=another-account",
    ]) {
      expect(await sentTo(path, cookie)).toBeNull()
    }
  })
})
