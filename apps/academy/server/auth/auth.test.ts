import { createFakeTransport } from "@imhogen/engine/email"
import { APIError } from "better-auth/api"
import { afterAll, beforeEach, describe, expect, it } from "vitest"

import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"

import { createAuth } from "./auth"

const database = createTestDatabase()

const transport = createFakeTransport()

const config = {
  secret: "test-secret-test-secret-test-secret-123",
  baseURL: "http://localhost:3001",
}

const auth = createAuth(database, { ...config, transport })

const PASSWORD = "correct-horse-battery"

const KWAKU = {
  name: "Kwaku Boateng",
  email: "kwaku@university.example",
  password: PASSWORD,
}

const signUp = (body: Partial<typeof KWAKU> = {}) =>
  auth.api.signUpEmail({ body: { ...KWAKU, callbackURL: "/", ...body } })

// The error a refused request answers with, or undefined when it went through.
async function refusal(request: Promise<unknown>) {
  try {
    await request
  } catch (error) {
    if (error instanceof APIError) {
      return { status: error.status, message: error.body?.message }
    }

    throw error
  }

  return undefined
}

async function people() {
  const { rows } = await database.pool.query<{
    name: string
    email: string
    account_type: string
    email_verified: boolean
  }>(
    "SELECT name, email, account_type, email_verified FROM people WHERE name <> 'System'"
  )

  return rows
}

async function passwords() {
  const { rows } = await database.pool.query<{ password: string }>(
    "SELECT password FROM accounts"
  )

  return rows
}

async function count(table: "sessions" | "person_company_roles") {
  const { rows } = await database.pool.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM ${table}`
  )

  return rows[0]!.n
}

async function logged() {
  const { rows } = await database.pool.query<{ action: string; email: string }>(
    "SELECT action, email FROM access_log ORDER BY created_at, id"
  )

  return rows
}

function lastLink() {
  return transport.sent.at(-1)!.text.match(/https?:\/\/\S+/)![0]
}

const cookieOf = (response: Response) =>
  response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0])
    .join("; ")

beforeEach(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  transport.sent.length = 0
})

afterAll(async () => {
  await database.pool.end()
})

describe("signing up", () => {
  it("makes a client account with no access, and sends Academy's email", async () => {
    await signUp()

    expect(await people()).toEqual([
      {
        name: KWAKU.name,
        email: KWAKU.email,
        account_type: "client",
        email_verified: false,
      },
    ])
    expect(await count("sessions")).toBe(0)
    expect(await count("person_company_roles")).toBe(0)
    expect(transport.sent).toHaveLength(1)
    expect(transport.sent[0]).toMatchObject({
      to: KWAKU.email,
      subject: "Confirm your email",
    })
    expect(transport.sent[0]!.text).toContain("IMHOGEN Academy account")
  })

  it("never makes a staff account, whatever is sent", async () => {
    const body = { ...KWAKU, accountType: "staff" }

    await refusal(auth.api.signUpEmail({ body }))

    expect(
      (await people()).filter((person) => person.account_type === "staff")
    ).toEqual([])
  })

  it("checks the name again, trimmed, whatever the form let through", async () => {
    const tooShort = { status: "BAD_REQUEST", message: "Enter your full name." }

    for (const name of ["", "Al", "  Al  "]) {
      expect(await refusal(signUp({ name }))).toEqual(tooShort)
    }

    expect(await refusal(signUp({ name: "a".repeat(101) }))).toEqual({
      status: "BAD_REQUEST",
      message: "Use at most 100 characters.",
    })
    expect(await people()).toEqual([])

    await signUp({ name: "  Ama ", email: "ama@example.com" })
    await signUp({ name: "a".repeat(100), email: "long@example.com" })

    expect((await people()).map((person) => person.name)).toEqual([
      "Ama",
      "a".repeat(100),
    ])
  })

  it("checks the email and the password again", async () => {
    await expect(signUp({ email: "kwaku" })).rejects.toThrow("email")
    await expect(signUp({ password: "1234567" })).rejects.toThrow("Password")
    expect(await people()).toEqual([])

    expect(await refusal(signUp({ password: "12345678" }))).toBeUndefined()
  })

  it("answers the same for an email that already has an account, and changes nothing", async () => {
    const first = await signUp()

    const before = { people: await people(), passwords: await passwords() }

    const again = await signUp({
      name: "Someone Else",
      email: "KWAKU@university.example",
      password: "another-password",
    })

    expect(again.token).toEqual(first.token)
    expect(Object.keys(again.user).toSorted()).toEqual(
      Object.keys(first.user).toSorted()
    )
    expect(again.user).toMatchObject({
      email: KWAKU.email,
      emailVerified: false,
    })
    expect({ people: await people(), passwords: await passwords() }).toEqual(
      before
    )
    // A name it refuses is refused for both, so that does not tell either.
    expect(await refusal(signUp({ name: "Al" }))).toEqual(
      await refusal(signUp({ name: "Al", email: "new@example.com" }))
    )
  })
})

describe("the time signing up takes", () => {
  // Sends nothing until it is let go, as a slow email provider would.
  function slowAuth() {
    const { promise: letGo, resolve: release } = Promise.withResolvers<void>()
    const tasks: Promise<unknown>[] = []

    const slow = createAuth(database, {
      ...config,
      transport: {
        name: "slow",
        send: async (message, options) => {
          await letGo

          return transport.send(message, options)
        },
      },
      runAfterAnswer: (task) => tasks.push(task),
    })

    return { slow, release, tasks }
  }

  it("does not wait for the email, which would tell a new address from one with an account", async () => {
    const { slow, release, tasks } = slowAuth()

    // Would never answer if it waited: the send is only let go below.
    await slow.api.signUpEmail({ body: KWAKU })

    expect(transport.sent).toEqual([])
    expect(tasks).toHaveLength(1)

    release()
    await Promise.all(tasks)

    expect(transport.sent.map((message) => message.to)).toEqual([KWAKU.email])
  })

  it("leaves asking for the link again waiting for the send, so it can say it failed", async () => {
    const { slow, release, tasks } = slowAuth()

    await signUp()
    transport.sent.length = 0

    const again = slow.api.sendVerificationEmail({
      body: { email: KWAKU.email },
    })

    // Longer than the 500 ms Better-Auth takes at least.
    const first = await Promise.race([
      again.then(() => "answered"),
      new Promise((resolve) => setTimeout(() => resolve("waiting"), 1000)),
    ])

    expect(first).toBe("waiting")
    expect(tasks).toEqual([])

    release()
    await again

    expect(transport.sent).toHaveLength(1)
  })
})

describe("confirming the email", () => {
  it("is needed before signing in, which sends the link again", async () => {
    await signUp()

    const { email, password } = KWAKU

    expect(
      await refusal(auth.api.signInEmail({ body: { email, password } }))
    ).toMatchObject({ status: "FORBIDDEN" })
    expect(transport.sent).toHaveLength(2)
    expect(await count("sessions")).toBe(0)
  })

  it("happens by opening the link, which signs the person in and opens Your projects", async () => {
    await signUp()

    const response = await auth.handler(new Request(lastLink()))

    const session = await auth.api.getSession({
      headers: new Headers({ cookie: cookieOf(response) }),
    })

    expect(response.headers.get("location")).toBe("/")
    expect(session?.user.email).toBe(KWAKU.email)
    expect((await people())[0]?.email_verified).toBe(true)
  })

  it("says so when the link could not be sent again", async () => {
    await signUp()

    const failing = createAuth(database, {
      ...config,
      transport: {
        name: "failing",
        send: async () => {
          throw new Error("Resend is down")
        },
      },
    })

    await expect(
      failing.api.sendVerificationEmail({ body: { email: KWAKU.email } })
    ).rejects.toThrow("The confirm-email link was not sent")
  })
})

describe("the access log", () => {
  it("has a line for signing up, signing in and signing out", async () => {
    await signUp()

    const response = await auth.handler(new Request(lastLink()))

    await auth.api.signOut({
      headers: new Headers({ cookie: cookieOf(response) }),
    })

    expect(await logged()).toEqual(
      ["signed_up", "signed_in", "signed_out"].map((action) => ({
        action,
        email: KWAKU.email,
      }))
    )
  })
})
