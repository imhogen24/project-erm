import { createFakeTransport } from "@imhogen/engine/email"
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest"

import { createTestDatabase, resetTestData } from "@/db/testing"

import { sendEmail } from "./email"

const database = createTestDatabase()

const entry = { to: "ama@example.com", kind: "sample", key: "sample-1" }

const text = () => ({ subject: "Hello", text: "Hello", html: "<p>Hello</p>" })

beforeEach(async () => {
  await resetTestData(database)
})

afterEach(() => {
  vi.unstubAllEnvs()
})

afterAll(async () => {
  await database.pool.end()
})

describe("sendEmail", () => {
  it("sends from Academy's address, once per key", async () => {
    vi.stubEnv("EMAIL_FROM", "noreply@academy.example.com")
    const transport = createFakeTransport()

    const row = await sendEmail(database, entry, text, transport)

    await sendEmail(database, entry, text, transport)

    expect(row.status).toBe("sent")
    expect(transport.sent).toEqual([
      { from: "noreply@academy.example.com", to: entry.to, ...text() },
    ])
  })

  it("logs a failed email in production when no Resend key is set", async () => {
    vi.stubEnv("EMAIL_FROM", "noreply@academy.example.com")
    vi.stubEnv("VERCEL_ENV", "production")
    vi.stubEnv("RESEND_API_KEY", "")

    const row = await sendEmail(database, entry, text)

    expect(row).toMatchObject({
      status: "failed",
      error: "RESEND_API_KEY is not set",
    })
  })
})
