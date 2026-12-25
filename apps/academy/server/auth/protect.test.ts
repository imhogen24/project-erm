import { NextRequest } from "next/server"
import { afterAll, describe, expect, it } from "vitest"

import { createTestDatabase } from "@/db/testing"

import { createAuth } from "./auth"
import { createProxy } from "./protect"

const database = createTestDatabase()

const proxy = createProxy(
  createAuth(database, {
    secret: "test-secret-test-secret-test-secret-123",
    baseURL: "http://localhost:3001",
  })
)

async function sentTo(path: string) {
  const response = await proxy(new NextRequest(`http://localhost:3001${path}`))
  const location = response.headers.get("location")

  return location && new URL(location).pathname
}

afterAll(async () => {
  await database.pool.end()
})

describe("what a signed-out person can open in Academy", () => {
  it("is signing in, signing up and confirming the email", async () => {
    for (const path of [
      "/sign-in",
      "/sign-up",
      "/verify-email",
      "/api/auth/sign-up/email",
    ]) {
      expect(await sentTo(path)).toBeNull()
    }
  })

  it("is nothing else", async () => {
    for (const path of ["/", "/nothing", "/sign-up/more", "/invite/token"]) {
      expect(await sentTo(path)).toBe("/sign-in")
    }
  })
})
