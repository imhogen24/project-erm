import { readResetLink } from "@imhogen/engine/auth/password-reset"
import { createFakeTransport, type Transport } from "@imhogen/engine/email"
import { APIError } from "better-auth/api"
import { hashPassword } from "better-auth/crypto"
import { and, eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import {
  accessLog,
  accounts,
  emailLog,
  people,
  rateLimits,
  sessions,
  verifications,
} from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"

import { createAuth, type AuthConfig } from "./auth"

// Hashing a password is slow on purpose, and some tests hash several.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 })

const database = createTestDatabase()

const transport = createFakeTransport()

const BASE = "http://localhost:3001"

const authWith = (config: Partial<AuthConfig> = {}) =>
  createAuth(database, {
    secret: "test-secret-test-secret-test-secret-123",
    baseURL: BASE,
    transport,
    ...config,
  })

const auth = authWith()

const failing: Transport = {
  name: "failing",
  send: () => Promise.reject(new Error("Resend is down")),
}

const OLD = "correct-horse-battery"

const NEW = "another-horse-battery"

const AMA = "ama@university.example"

const KOFI = "kofi@university.example"

const SYSTEM = "system@erm.invalid"

// One hash for all, as it is slow.
const stored = hashPassword(OLD)

async function addPerson(email: string, name: string, emailVerified = true) {
  const [person] = await database
    .insert(people)
    .values({ name, email, emailVerified, accountType: "client" })
    .returning()

  await database.insert(accounts).values({
    personId: person!.id,
    accountId: person!.id,
    providerId: "credential",
    password: await stored,
  })

  return person!.id
}

// As the page asks, over HTTP. Every answer as its status and words.
async function ask(
  email: string,
  asked = auth,
  body: Record<string, string> = {}
) {
  const response = await asked.handler(
    new Request(`${BASE}/api/auth/request-password-reset`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-forwarded-for": "203.0.113.7",
      },
      body: JSON.stringify({ email, ...body }),
    })
  )

  return { status: response.status, words: await response.text() }
}

const linkOf = (text: string) => new URL(text.match(/https?:\/\/\S+/)![0])

const tokenOf = (text: string) => linkOf(text).searchParams.get("token")!

async function newToken(email = AMA) {
  await ask(email)

  return tokenOf(transport.sent.at(-1)!.text)
}

const save = (token: string, newPassword = NEW, asked = auth) =>
  asked.api.resetPassword({ body: { token, newPassword } })

async function refusal(request: Promise<unknown>) {
  try {
    await request
  } catch (error) {
    if (error instanceof APIError) {
      return error.body?.code
    }

    throw error
  }

  return undefined
}

const trySignIn = (email: string, password: string) =>
  auth.api.signInEmail({ body: { email, password } }).then(
    () => true,
    () => false
  )

// Moves the emails to an address back in time.
const age = (minutes: number) =>
  database.pool.query(
    "UPDATE email_log SET created_at = created_at - make_interval(mins => $1)",
    [minutes]
  )

const subjects = () => transport.sent.map(({ to, subject }) => [to, subject])

let ama = ""

beforeEach(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  transport.sent.length = 0
  ama = await addPerson(AMA, "Ama Owusu")
})

afterAll(async () => {
  await database.pool.end()
})

describe("asking for a link", () => {
  it("answers the same for every address, a fourth ask and a send that failed", async () => {
    await addPerson(KOFI, "Kofi Mensah", false)

    const answer = await ask(AMA)

    expect(answer.status).toBe(200)

    for (const email of [KOFI, "nobody@university.example", SYSTEM]) {
      expect(await ask(email)).toEqual(answer)
    }

    expect(await ask(AMA)).toEqual(answer)
    expect(await ask(AMA)).toEqual(answer)
    expect(await ask(AMA)).toEqual(answer)
    expect(await ask(AMA, authWith({ transport: failing }))).toEqual(answer)

    await age(31)

    expect(await ask(AMA, authWith({ transport: failing }))).toEqual(answer)
    expect(await database.$count(emailLog, eq(emailLog.status, "failed"))).toBe(
      1
    )
  })

  it("sends the link to Academy's own page, whatever the case of the email", async () => {
    await ask("AMA@University.Example")

    const [sent] = transport.sent

    expect(sent).toMatchObject({ to: AMA, subject: "Choose a new password" })
    expect(sent!.text).toContain("Hello Ama Owusu,")

    const link = linkOf(sent!.text)

    expect(link.origin + link.pathname).toBe(`${BASE}/reset-password`)
    expect([...link.searchParams.keys()]).toEqual(["token"])
  })

  it("ignores an address the request asks to be sent to, as production checks it", async () => {
    // The library leaves the check out in tests.
    const strict = authWith()

    ;(await strict.$context).skipOriginCheck = false

    const plain = await ask(AMA, strict)

    const answer = await ask(AMA, strict, {
      redirectTo: "https://bad.example/steal",
      callbackURL: "https://bad.example/steal",
    })

    expect(answer).toEqual(plain)
    expect(transport.sent).toHaveLength(2)
    expect(linkOf(transport.sent[1]!.text).origin).toBe(BASE)
    expect(transport.sent[1]!.text).not.toContain("bad.example")
  })

  it("sends an unconfirmed address its confirm link and no reset link, and the system person nothing", async () => {
    await addPerson(KOFI, "Kofi Mensah", false)
    await ask(KOFI)
    await ask(SYSTEM)
    await ask("nobody@university.example")

    expect(subjects()).toEqual([[KOFI, "Confirm your email"]])

    const link = linkOf(transport.sent[0]!.text)

    expect(link.pathname).toBe("/api/auth/verify-email")
    expect(link.searchParams.get("callbackURL")).toBe("/")
  })

  it("does not wait for the email", async () => {
    const { promise: letGo, resolve: release } = Promise.withResolvers<void>()
    const tasks: Promise<unknown>[] = []

    const slow = authWith({
      transport: {
        name: "slow",
        send: async (message, options) => {
          await letGo

          return transport.send(message, options)
        },
      },
      runAfterAnswer: (task) => tasks.push(task),
    })

    // Would never answer if it waited: the send is only let go below.
    expect((await ask(AMA, slow)).status).toBe(200)
    expect(transport.sent).toEqual([])

    release()
    await Promise.all(tasks)
    expect(subjects()).toEqual([[AMA, "Choose a new password"]])
  })

  it("keeps only a hash of the token, and no token in the email log", async () => {
    const token = await newToken()
    const rows = await database.select().from(verifications)

    expect(rows).toHaveLength(1)
    expect(rows[0]!.value).toBe(ama)
    expect(JSON.stringify(rows)).not.toContain(token)

    const [logged] = await database.select().from(emailLog)

    expect(logged!.kind).toBe("password_reset")
    expect(logged!.key).toMatch(new RegExp(`^password_reset:${ama}:`))
    expect(JSON.stringify(logged)).not.toContain(token)
  })
})

describe("three emails in 30 minutes", () => {
  it("sends no fourth until the first are 30 minutes old", async () => {
    for (let each = 0; each < 4; each += 1) {
      await ask(AMA)
    }

    expect(transport.sent).toHaveLength(3)

    await age(29)
    await ask(AMA)
    expect(transport.sent).toHaveLength(3)

    await age(2)
    await ask(AMA)
    expect(transport.sent).toHaveLength(4)
  })

  it("counts asks at the same moment too", async () => {
    await Promise.all(Array.from({ length: 8 }, () => ask(AMA)))

    expect(transport.sent).toHaveLength(3)
  })

  it("does not count an email that failed, one to another address or of another kind", async () => {
    await addPerson(KOFI, "Kofi Mensah")

    const broken = authWith({ transport: failing })

    for (let each = 0; each < 3; each += 1) {
      await ask(AMA, broken)
      await ask(KOFI)
    }

    await database.insert(emailLog).values(
      ["a", "b", "c"].map((key) => ({
        key,
        recipient: AMA,
        kind: "password_changed",
        status: "sent" as const,
      }))
    )

    transport.sent.length = 0
    await ask(AMA)

    expect(subjects()).toEqual([[AMA, "Choose a new password"]])
  })

  it("holds for the confirm link of an unconfirmed address as well", async () => {
    await addPerson(KOFI, "Kofi Mensah", false)

    for (let each = 0; each < 4; each += 1) {
      await ask(KOFI)
    }

    expect(transport.sent).toHaveLength(3)
  })
})

describe("too many requests from one network address", () => {
  const limited = authWith({ limitsRequests: true })

  it("refuses the 11th for a link, and counts in the database", async () => {
    for (let each = 0; each < 10; each += 1) {
      expect((await ask("nobody@university.example", limited)).status).toBe(200)
    }

    expect((await ask(AMA, limited)).status).toBe(429)
    expect(transport.sent).toEqual([])

    const rows = await database.select().from(rateLimits)

    expect(rows).toMatchObject([{ count: 10 }])
    expect(rows[0]!.key).toContain("/request-password-reset")

    // As soon as the 10 minutes are over.
    await database
      .update(rateLimits)
      .set({ lastRequest: Date.now() - 10 * 60 * 1000 })

    expect((await ask(AMA, limited)).status).toBe(200)
  })

  it("refuses the 11th password as well", async () => {
    const saveOver = () =>
      limited.handler(
        new Request(`${BASE}/api/auth/reset-password`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ token: "made-up", newPassword: NEW }),
        })
      )

    for (let each = 0; each < 10; each += 1) {
      expect((await saveOver()).status).toBe(400)
    }

    expect((await saveOver()).status).toBe(429)
  })

  it("counts nothing unless it is switched on", async () => {
    for (let each = 0; each < 11; each += 1) {
      expect((await ask("nobody@university.example")).status).toBe(200)
    }

    expect(await database.$count(rateLimits)).toBe(0)
  })
})

describe("the link", () => {
  it("names its account, and is not used up by opening it", async () => {
    const token = await newToken()

    expect(await readResetLink(auth, token)).toEqual({ email: AMA })
    expect(await readResetLink(auth, token)).toEqual({ email: AMA })
    expect(await refusal(save(token))).toBeUndefined()
    expect(await readResetLink(auth, token)).toBeUndefined()
    expect(await refusal(save(token, "a-third-password"))).toBe("INVALID_TOKEN")
  })

  it("works for 30 minutes", async () => {
    const before = Date.now()

    const token = await newToken()
    const [row] = await database.select().from(verifications)
    const lasts = row!.expiresAt.getTime() - before

    expect(lasts).toBeGreaterThanOrEqual(30 * 60 * 1000 - 1000)
    expect(lasts).toBeLessThan(30 * 60 * 1000 + 10_000)

    await database
      .update(verifications)
      .set({ expiresAt: new Date(Date.now() - 1) })

    expect(await readResetLink(auth, token)).toBeUndefined()
    expect(await refusal(save(token))).toBe("INVALID_TOKEN")
    expect(await trySignIn(AMA, OLD)).toBe(true)
  })

  it("made up, or the hash that is stored, opens nothing", async () => {
    await newToken()

    const [row] = await database.select().from(verifications)

    for (const token of ["made-up", "", row!.identifier]) {
      expect(await readResetLink(auth, token)).toBeUndefined()
    }
  })

  it("refuses a password that is too short or too long, and stays", async () => {
    const token = await newToken()

    expect(await refusal(save(token, "1234567"))).toBe("PASSWORD_TOO_SHORT")
    expect(await refusal(save(token, "a".repeat(129)))).toBe(
      "PASSWORD_TOO_LONG"
    )
    expect(await refusal(save(token, "a".repeat(128)))).toBeUndefined()
  })
})

describe("saving the new password", () => {
  const sessionsOf = (personId: string) =>
    database.$count(sessions, eq(sessions.personId, personId))

  const signedOut = (personId: string) =>
    database.$count(
      accessLog,
      and(eq(accessLog.personId, personId), eq(accessLog.action, "signed_out"))
    )

  it("replaces the old one, and stops the person's other links alone", async () => {
    const kofi = await addPerson(KOFI, "Kofi Mensah")

    await database.insert(verifications).values({
      identifier: `sign_up_browser:${ama}`,
      value: "a waiting sign-up",
      expiresAt: new Date(Date.now() + 60_000),
    })

    const [first, second, kofis] = [
      await newToken(),
      await newToken(),
      await newToken(KOFI),
    ]

    await save(second)

    expect(await readResetLink(auth, first)).toBeUndefined()
    expect(await refusal(save(first))).toBe("INVALID_TOKEN")
    expect(await readResetLink(auth, kofis)).toEqual({ email: KOFI })
    expect(
      (await database.select().from(verifications))
        .map(({ value }) => value)
        .toSorted()
    ).toEqual([kofi, "a waiting sign-up"].toSorted())
    expect(await trySignIn(AMA, OLD)).toBe(false)
    expect(await trySignIn(AMA, NEW)).toBe(true)
  })

  it("ends every session of that person and of nobody else, each with its line", async () => {
    const kofi = await addPerson(KOFI, "Kofi Mensah")

    await trySignIn(AMA, OLD)
    await trySignIn(AMA, OLD)
    await trySignIn(KOFI, OLD)

    // One that ran out ended before, and writes nothing.
    await database.insert(sessions).values({
      personId: ama,
      token: "ran-out",
      expiresAt: new Date(Date.now() - 60_000),
    })

    await save(await newToken())

    expect(await sessionsOf(ama)).toBe(0)
    expect(await sessionsOf(kofi)).toBe(1)
    expect(await signedOut(ama)).toBe(2)
    expect(await signedOut(kofi)).toBe(0)
  })

  it("tells the person, with the way to a new password", async () => {
    await save(await newToken())

    const sent = transport.sent.at(-1)!

    expect(sent).toMatchObject({
      to: AMA,
      subject: "Your password was changed",
    })
    expect(linkOf(sent.text).toString()).toBe(`${BASE}/forgot-password`)

    const [logged] = await database
      .select()
      .from(emailLog)
      .where(eq(emailLog.kind, "password_changed"))

    expect(logged).toMatchObject({ recipient: AMA, status: "sent" })
    expect(logged!.key).toMatch(new RegExp(`^password_changed:${ama}:`))
  })

  it("holds when that email fails", async () => {
    await trySignIn(AMA, OLD)

    const token = await newToken()

    await save(token, NEW, authWith({ transport: failing }))

    expect(await sessionsOf(ama)).toBe(0)
    expect(await trySignIn(AMA, NEW)).toBe(true)
    expect(
      await database.$count(
        emailLog,
        and(
          eq(emailLog.kind, "password_changed"),
          eq(emailLog.status, "failed")
        )
      )
    ).toBe(1)
  })
})
