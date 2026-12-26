import { NextRequest } from "next/server"
import { describe, expect, it } from "vitest"

import { createProxy } from "./protect"

const signedOut = { api: { getSession: async () => null } }

const signedIn = { api: { getSession: async () => ({ user: {} }) } }

const none = { paths: [], under: [] }

const visit = (path: string) => new NextRequest(`http://localhost:3000${path}`)

const sentTo = (response: Response) => {
  const location = response.headers.get("location")

  return location && new URL(location).pathname
}

describe("an app's route protection", () => {
  it("needs a session for everything an app does not list, but for signing in", async () => {
    const proxy = createProxy(signedOut, { open: none, production: false })

    for (const path of ["/", "/projects", "/sign-up", "/invite/token"]) {
      expect(sentTo(await proxy(visit(path)))).toBe("/sign-in")
    }

    for (const path of ["/sign-in", "/api/auth/sign-in/email"]) {
      expect(sentTo(await proxy(visit(path)))).toBeNull()
    }
  })

  it("opens a listed path exactly, and everything under a listed folder", async () => {
    const proxy = createProxy(signedOut, {
      open: { paths: ["/", "/join"], under: ["/team/"] },
      production: false,
    })

    for (const path of ["/", "/join", "/team/a", "/team/a/b"]) {
      expect(sentTo(await proxy(visit(path)))).toBeNull()
    }

    for (const path of ["/join/a", "/joined", "/team", "/teams"]) {
      expect(sentTo(await proxy(visit(path)))).toBe("/sign-in")
    }
  })

  it("sends a signed-in person where the app says first, but never from the auth's own routes", async () => {
    const proxy = createProxy(signedIn, {
      open: { paths: ["/sign-up"], under: [] },
      production: false,
      goFirst: async (_session, { pathname }) =>
        pathname === "/form" ? undefined : "/form",
    })

    for (const path of ["/", "/projects", "/sign-up", "/sign-in"]) {
      expect(sentTo(await proxy(visit(path)))).toBe("/form")
    }

    for (const path of ["/form", "/api/auth/sign-out"]) {
      expect(sentTo(await proxy(visit(path)))).toBeNull()
    }
  })

  it("asks a signed-out person to sign in first", async () => {
    const proxy = createProxy(signedOut, {
      open: none,
      production: false,
      goFirst: async () => "/form",
    })

    expect(sentTo(await proxy(visit("/")))).toBe("/sign-in")
    expect(sentTo(await proxy(visit("/sign-in")))).toBeNull()
  })

  it("lets a signed-in person through, but never to a developers' page in production", async () => {
    const rewriteOf = async (production: boolean) => {
      const proxy = createProxy(signedIn, { open: none, production })
      const response = await proxy(visit("/dev/form-preview"))

      return response.headers.get("x-middleware-rewrite")
    }

    expect(await rewriteOf(false)).toBeNull()
    expect(await rewriteOf(true)).toContain("/404")
  })
})
