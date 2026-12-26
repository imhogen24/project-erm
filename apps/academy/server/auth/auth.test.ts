import { createFakeTransport } from "@imhogen/engine/email"
import { APIError, createEmailVerificationToken } from "better-auth/api"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"

import { createAuth } from "./auth"

// Checking a password is slow on purpose, and some tests check several.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 })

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

const cookieOf = ({ headers }: { headers: Headers }) =>
  headers
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0])
    .join("; ")

// In one browser, so the link needs no password.
async function signUpAndOpenLink() {
  const { headers } = await auth.api.signUpEmail({
    body: { ...KWAKU, callbackURL: "/" },
    returnHeaders: true,
  })

  return auth.handler(
    new Request(lastLink(), { headers: { cookie: cookieOf({ headers }) } })
  )
}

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

  it("answers the same for an email that already has a confirmed account, and changes nothing", async () => {
    const first = await signUp()

    await database.pool.query("UPDATE people SET email_verified = true")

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

// A browser: signs up, opens links and keeps its cookies.
function browser() {
  let cookie = ""

  const keep = (headers: Headers) => {
    cookie = headers
      .getSetCookie()
      .map((each) => each.split(";")[0])
      .join("; ")
  }

  return {
    async signUp(body: { name: string; email: string; password: string }) {
      const { headers } = await auth.api.signUpEmail({
        body,
        returnHeaders: true,
      })

      keep(headers)
    },
    // Where the link leads, and whether it signed the person in.
    async open(link: string) {
      const response = await auth.handler(
        new Request(link, { headers: { cookie } })
      )

      return {
        to: response.headers.get("location"),
        signedIn: response.headers
          .getSetCookie()
          .some((each) => each.includes("session_token")),
      }
    },
  }
}

const sentLinks = () =>
  transport.sent.map((message) => message.text.match(/https?:\/\/\S+/)![0])

describe("two sign-ups for one address that nobody has confirmed", () => {
  const FIRST = { ...KWAKU, name: "Kofi Prank", password: "first-password" }

  const SECOND = { ...KWAKU, password: "second-password" }

  const CHOSEN = { name: "Ama Owusu", password: "chosen-password" }

  const trySignIn = ({ password }: { password: string }) =>
    auth.api
      .signInEmail({ body: { email: KWAKU.email, password } })
      .then(({ user }) => user.name)
      .catch(() => "refused")

  const tokenOf = (link: string) => new URL(link).searchParams.get("token")!

  it("keeps only the last name and password, and sends it a link", async () => {
    const first = browser()
    const second = browser()

    await first.signUp(FIRST)
    await second.signUp(SECOND)

    const [older, newer] = sentLinks()

    expect(sentLinks()).toHaveLength(2)
    expect((await first.open(older!)).signedIn).toBe(false)
    expect(await trySignIn(SECOND)).toBe("refused")

    expect((await second.open(newer!)).signedIn).toBe(true)
    expect(await trySignIn(FIRST)).toBe("refused")
    expect(await trySignIn(SECOND)).toBe(SECOND.name)
  })

  it("stops an older link even when both chose the same password", async () => {
    const first = browser()

    await first.signUp(FIRST)
    await browser().signUp({ ...SECOND, password: FIRST.password })

    expect((await first.open(sentLinks()[0]!)).signedIn).toBe(false)
  })

  it("keeps every link of one sign-up working, such as one sent again", async () => {
    const person = browser()

    await person.signUp(FIRST)
    await auth.api.sendVerificationEmail({ body: { email: FIRST.email } })

    expect(sentLinks()).toHaveLength(2)
    expect((await person.open(sentLinks()[0]!)).signedIn).toBe(true)
  })

  it("changes nothing once the email is confirmed", async () => {
    const person = browser()

    await person.signUp(FIRST)
    expect((await person.open(sentLinks()[0]!)).signedIn).toBe(true)

    await browser().signUp(SECOND)

    expect(sentLinks()).toHaveLength(1)
    expect(await trySignIn(FIRST)).toBe(FIRST.name)
    expect(await trySignIn(SECOND)).toBe("refused")
  })

  it("never touches the system person", async () => {
    await browser().signUp({ ...SECOND, email: "system@erm.invalid" })

    const { rows } = await database.pool.query(
      "SELECT name FROM people WHERE email = 'system@erm.invalid'"
    )

    expect(rows).toEqual([{ name: "System" }])
    expect(sentLinks()).toEqual([])
  })

  it("asks the owner for a password when somebody else signed up last", async () => {
    const owner = browser()

    // The owner signed up too, so their browser holds a key, but not for this.
    await owner.signUp(SECOND)
    await browser().signUp(FIRST)
    await auth.api.sendVerificationEmail({ body: { email: FIRST.email } })

    const link = sentLinks().at(-1)!
    const token = tokenOf(link)

    expect(await owner.open(link)).toEqual({
      to: `/verify-email?token=${token}`,
      signedIn: false,
    })
    expect(await trySignIn(FIRST)).toBe("refused")

    const { headers } = await auth.api.confirmSignUp({
      body: { ...CHOSEN, token },
      returnHeaders: true,
    })

    expect(headers.getSetCookie().join()).toContain("session_token")
    expect(await trySignIn(FIRST)).toBe("refused")
    expect(await trySignIn(SECOND)).toBe("refused")
    expect(await trySignIn(CHOSEN)).toBe(CHOSEN.name)
  })

  // What a sign-up that replaces the waiting one does, stopped halfway.
  async function whileReplacing(open: () => Promise<{ signedIn: boolean }>) {
    const client = await database.pool.connect()

    try {
      await client.query("BEGIN")
      await client.query("SELECT 1 FROM people WHERE email = $1 FOR UPDATE", [
        KWAKU.email,
      ])

      const opening = open()

      // Until opening the link waits for the row.
      await expect
        .poll(async () => {
          const { rows } = await database.pool.query<{ n: number }>(
            "SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'"
          )

          return rows[0]!.n
        })
        .toBe(1)
      await client.query("UPDATE accounts SET password = 'of the attacker'")
      await client.query("COMMIT")

      return await opening
    } finally {
      client.release()
    }
  }

  it("does not confirm a sign-up that takes its place while the link opens", async () => {
    const owner = browser()

    await owner.signUp(SECOND)

    const { signedIn } = await whileReplacing(() => owner.open(sentLinks()[0]!))

    const { rows } = await database.pool.query(
      "SELECT email_verified FROM people WHERE email = $1",
      [KWAKU.email]
    )

    const { rows: sessions } = await database.pool.query(
      "SELECT 1 FROM sessions"
    )

    expect(signedIn).toBe(false)
    expect(rows).toEqual([{ email_verified: false }])
    expect(sessions).toEqual([])
  })

  it("sends a replaced or expired link to the page that says so, and a used one to the app", async () => {
    const first = browser()
    const second = browser()

    await first.signUp(FIRST)
    await second.signUp(SECOND)

    const [older, newer] = sentLinks()

    const expired = new URL(newer!)

    expired.searchParams.set(
      "token",
      await createEmailVerificationToken(
        config.secret,
        KWAKU.email,
        undefined,
        -60
      )
    )

    for (const link of [older!, expired.toString()]) {
      expect(await second.open(link)).toEqual({
        to: `/verify-email?token=${tokenOf(link)}`,
        signedIn: false,
      })
    }

    expect(await second.open(newer!)).toEqual({ to: "/", signedIn: true })
    expect(await second.open(newer!)).toEqual({ to: "/", signedIn: false })
  })

  // For /sign-up?as=lecturer: the link opens the form with that answer.
  it("keeps what the link's path says, in the same browser and in another", async () => {
    const person = browser()
    const callbackURL = "/welcome?as=lecturer"

    await person.signUp(FIRST)
    await auth.api.sendVerificationEmail({
      body: { email: FIRST.email, callbackURL },
    })

    const link = sentLinks().at(-1)!

    expect(await browser().open(link)).toEqual({
      to: `/verify-email?as=lecturer&token=${tokenOf(link)}`,
      signedIn: false,
    })
    expect(await person.open(link)).toEqual({
      to: callbackURL,
      signedIn: true,
    })
  })

  it("never leads to another website", async () => {
    const person = browser()

    await person.signUp(FIRST)

    const link = new URL(sentLinks()[0]!)

    link.searchParams.set("callbackURL", "https://bad.example/")

    expect(await person.open(link.toString())).toEqual({
      to: "/",
      signedIn: true,
    })
  })

  it("takes a password only once, and only from the newest link", async () => {
    await browser().signUp(FIRST)
    await browser().signUp(SECOND)

    const [older, newer] = sentLinks()

    const choose = (link: string, password: string) =>
      auth.api.confirmSignUp({
        body: { name: CHOSEN.name, password, token: tokenOf(link) },
      })

    await expect(choose(older!, CHOSEN.password)).rejects.toThrow(
      "This link no longer works."
    )
    await expect(choose(newer!, "1234567")).rejects.toThrow(
      "Use at least 8 characters."
    )
    await choose(newer!, CHOSEN.password)
    await expect(choose(newer!, "one-more-password")).rejects.toThrow(
      "This link no longer works."
    )
    expect(await trySignIn(CHOSEN)).toBe(CHOSEN.name)
  })
})

it("gives every sign-up a browser key, so having an account does not show", async () => {
  const cookies = async () => {
    const { headers } = await auth.api.signUpEmail({
      body: KWAKU,
      returnHeaders: true,
    })

    return headers.getSetCookie().map((each) => each.replace(/=[^;]+/, "="))
  }

  const fresh = await cookies()
  const unconfirmed = await cookies()

  await database.pool.query("UPDATE people SET email_verified = true")

  expect(fresh).toHaveLength(1)
  expect(fresh[0]).toContain("HttpOnly")
  expect(unconfirmed).toEqual(fresh)
  expect(await cookies()).toEqual(fresh)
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

  it("does not wait for a second sign-up to replace the first", async () => {
    await signUp()
    transport.sent.length = 0

    const { slow, release, tasks } = slowAuth()

    await slow.api.signUpEmail({ body: KWAKU })
    expect(transport.sent).toEqual([])
    expect(tasks).toHaveLength(1)

    release()
    await Promise.all(tasks)
    expect(transport.sent).toHaveLength(1)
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
    const response = await signUpAndOpenLink()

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
    const response = await signUpAndOpenLink()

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
