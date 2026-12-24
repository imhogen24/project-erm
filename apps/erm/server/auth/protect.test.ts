import { hashPassword } from "better-auth/crypto"
import { NextRequest } from "next/server"
import { afterAll, beforeEach, describe, expect, it } from "vitest"

import { createTestDatabase, resetTestData } from "@/db/testing"

import { createAuth } from "./auth"
import { createProxy } from "./protect"

const database = createTestDatabase()

const auth = createAuth(database, {
  secret: "test-secret-test-secret-test-secret-123",
  baseURL: "http://localhost:3000",
})

const proxy = createProxy(auth)

const EMAIL = "ama@example.com"

const PASSWORD = "correct-horse-battery"

async function signedInCookie() {
  const { rows } = await database.pool.query<{ id: string }>(
    "INSERT INTO people (name, email, email_verified) VALUES ('Ama', $1, true) RETURNING id",
    [EMAIL]
  )

  await database.pool.query(
    "INSERT INTO accounts (person_id, account_id, provider_id, password) VALUES ($1, $2, 'credential', $3)",
    [rows[0]!.id, rows[0]!.id, await hashPassword(PASSWORD)]
  )

  const { headers } = await auth.api.signInEmail({
    body: { email: EMAIL, password: PASSWORD },
    returnHeaders: true,
  })

  return headers
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0])
    .join("; ")
}

function request(path: string, cookie?: string) {
  return new NextRequest(`http://localhost:3000${path}`, {
    headers: cookie ? { cookie } : {},
  })
}

function redirectsToSignIn(response: Response) {
  const location = response.headers.get("location")

  return (
    response.status >= 300 &&
    response.status < 400 &&
    new URL(location ?? "", "http://localhost:3000").pathname === "/sign-in"
  )
}

beforeEach(async () => {
  await resetTestData(database)
})

afterAll(async () => {
  await database.pool.end()
})

describe("route protection", () => {
  it("sends a signed-out visitor from a protected route to /sign-in", async () => {
    expect(redirectsToSignIn(await proxy(request("/projects")))).toBe(true)
  })

  it("protects the home page too", async () => {
    expect(redirectsToSignIn(await proxy(request("/")))).toBe(true)
  })

  it("protects a route that nobody listed anywhere", async () => {
    expect(redirectsToSignIn(await proxy(request("/some/new/route")))).toBe(
      true
    )
  })

  it("lets a signed-in person through", async () => {
    const cookie = await signedInCookie()

    const response = await proxy(request("/projects", cookie))

    expect(redirectsToSignIn(response)).toBe(false)
    expect(response.headers.get("x-middleware-next")).toBe("1")
  })

  it("sends a person back to /sign-in after signing out", async () => {
    const cookie = await signedInCookie()

    await auth.api.signOut({ headers: new Headers({ cookie }) })

    expect(redirectsToSignIn(await proxy(request("/projects", cookie)))).toBe(
      true
    )
  })

  it("sends a visitor with a made-up session cookie to /sign-in", async () => {
    const response = await proxy(
      request("/projects", "better-auth.session_token=not-a-real-session")
    )

    expect(redirectsToSignIn(response)).toBe(true)
  })

  it("leaves /sign-in open, so there is no redirect loop", async () => {
    const response = await proxy(request("/sign-in"))

    expect(redirectsToSignIn(response)).toBe(false)
    expect(response.headers.get("x-middleware-next")).toBe("1")
  })

  it("leaves Better-Auth's own routes open", async () => {
    const response = await proxy(request("/api/auth/sign-in/email"))

    expect(redirectsToSignIn(response)).toBe(false)
  })

  it("sends a signed-out visitor who opens a client file to /sign-in", async () => {
    const path = `/api/files/${crypto.randomUUID()}?ref=${encodeURIComponent("https://utfs.io/f/key")}`

    expect(redirectsToSignIn(await proxy(request(path)))).toBe(true)
  })

  it("leaves the upload route open for UploadThing's callback, which checks its own signature", async () => {
    expect(redirectsToSignIn(await proxy(request("/api/uploadthing")))).toBe(
      false
    )
    expect(
      redirectsToSignIn(await proxy(request("/api/uploadthing/other")))
    ).toBe(true)
  })

  it("leaves the Inngest route open for its calls, which carry a signature and no session", async () => {
    expect(redirectsToSignIn(await proxy(request("/api/inngest")))).toBe(false)
    expect(redirectsToSignIn(await proxy(request("/api/inngest/other")))).toBe(
      true
    )
  })

  it("does not open a path that only starts like /sign-in", async () => {
    expect(redirectsToSignIn(await proxy(request("/sign-in-admin")))).toBe(true)
  })

  it("leaves sign-up and the confirm-email page open, since there is no session yet", async () => {
    for (const path of ["/sign-up", "/verify-email"]) {
      expect(redirectsToSignIn(await proxy(request(path)))).toBe(false)
    }
  })

  it("does not open a path that only starts like /sign-up", async () => {
    expect(redirectsToSignIn(await proxy(request("/sign-up/admin")))).toBe(true)
  })

  it("leaves invite links open, since the person has no account yet", async () => {
    const response = await proxy(request("/invite/some-token"))

    expect(redirectsToSignIn(response)).toBe(false)
    expect(response.headers.get("x-middleware-next")).toBe("1")
  })

  it("does not open a path that only starts like /invite", async () => {
    expect(redirectsToSignIn(await proxy(request("/invite-admin")))).toBe(true)
    expect(redirectsToSignIn(await proxy(request("/invites")))).toBe(true)
  })

  it("keeps the invite admin page behind a sign-in", async () => {
    expect(redirectsToSignIn(await proxy(request("/admin/invites")))).toBe(true)
  })
})

describe("development-only pages", () => {
  const production = createProxy(auth, { production: true })

  it("answers not found in production, even for a signed-in person", async () => {
    const cookie = await signedInCookie()

    for (const path of ["/dev/form-preview", "/dev/anything"]) {
      const response = await production(request(path, cookie))

      expect(response.headers.get("x-middleware-rewrite")).toContain("/404")
    }
  })

  it("answers not found in production without sending a visitor to sign in", async () => {
    const response = await production(request("/dev/form-preview"))

    expect(redirectsToSignIn(response)).toBe(false)
    expect(response.headers.get("x-middleware-rewrite")).toContain("/404")
  })

  it("still needs a sign-in outside production", async () => {
    const development = createProxy(auth, { production: false })

    expect(
      redirectsToSignIn(await development(request("/dev/form-preview")))
    ).toBe(true)
  })

  it("lets a signed-in person through outside production", async () => {
    const cookie = await signedInCookie()
    const development = createProxy(auth, { production: false })

    const response = await development(request("/dev/form-preview", cookie))

    expect(response.headers.get("x-middleware-next")).toBe("1")
  })

  it("does not hide a path that only starts like /dev", async () => {
    const cookie = await signedInCookie()

    const response = await production(request("/developers", cookie))

    expect(response.headers.get("x-middleware-rewrite")).toBeNull()
  })
})
