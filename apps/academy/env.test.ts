import { afterEach, describe, expect, it, vi } from "vitest"

import { checkEnv, env, requireEnv } from "./env"

afterEach(() => {
  vi.unstubAllEnvs()
})

function stubRunningServer() {
  vi.stubEnv("DATABASE_URL", "postgres://erm:erm@localhost:5433/academy_test")
  vi.stubEnv("BETTER_AUTH_SECRET", "secret")
  vi.stubEnv("BETTER_AUTH_URL", "http://localhost:3001")
}

describe("env", () => {
  it("reads a value when it is used, so a test that changes it sees the change", () => {
    vi.stubEnv("EMAIL_FROM", "first@example.com")
    expect(env.EMAIL_FROM).toBe("first@example.com")

    vi.stubEnv("EMAIL_FROM", "second@example.com")
    expect(env.EMAIL_FROM).toBe("second@example.com")
  })

  it("treats an empty value as not set", () => {
    vi.stubEnv("RESEND_API_KEY", "")
    vi.stubEnv("EMAIL_FROM", "")

    expect(env.RESEND_API_KEY).toBeUndefined()
    expect(() => requireEnv("EMAIL_FROM")).toThrow("EMAIL_FROM is not set")
  })

  it("names a required value that is missing", () => {
    vi.stubEnv("BETTER_AUTH_SECRET", "")

    expect(() => env.BETTER_AUTH_SECRET).toThrow(
      "BETTER_AUTH_SECRET is not set"
    )
  })

  it("refuses a database address that is not a Postgres URL, such as one left encrypted", () => {
    vi.stubEnv("DATABASE_URL", "encrypted:BDx9")

    expect(() => env.DATABASE_URL).toThrow("DATABASE_URL is not valid")
  })
})

describe("checkEnv", () => {
  it("passes with what a running server needs", () => {
    stubRunningServer()

    expect(() => checkEnv()).not.toThrow()
  })

  it("passes without Inngest's variables, which are read once they are set", () => {
    stubRunningServer()

    for (const name of [
      "INNGEST_DEV",
      "INNGEST_SIGNING_KEY",
      "INNGEST_EVENT_KEY",
    ] as const) {
      vi.stubEnv(name, undefined)
      expect(() => checkEnv()).not.toThrow()
      expect(env[name]).toBeUndefined()

      vi.stubEnv(name, "set")
      expect(env[name]).toBe("set")
    }
  })

  it("names every variable that is missing or not valid", () => {
    stubRunningServer()
    vi.stubEnv("DATABASE_URL", "")
    vi.stubEnv("BETTER_AUTH_URL", "localhost:3001")

    expect(() => checkEnv()).toThrow(
      "Environment variables missing or not valid: DATABASE_URL, BETTER_AUTH_URL."
    )
  })

  it("waits for the server during a production build, which has no secrets", () => {
    vi.stubEnv("NEXT_PHASE", "phase-production-build")
    vi.stubEnv("DATABASE_URL", "")

    expect(() => checkEnv()).not.toThrow()
  })
})
