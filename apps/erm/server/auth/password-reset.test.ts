import { afterAll, beforeEach, expect, it } from "vitest"

import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import { createFakeTransport } from "@/server/email/email"

import { createAuth } from "./auth"

const database = createTestDatabase()

const transport = createFakeTransport()

const auth = createAuth(database, {
  secret: "test-secret-test-secret-test-secret-123",
  baseURL: "http://localhost:3000",
  transport,
})

beforeEach(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
})

afterAll(async () => {
  await database.pool.end()
})

// Only Academy has a way back for a forgotten password (RDP-500).
it("refuses to send a link for a forgotten password, and limits as before", async () => {
  await database.pool.query(
    "INSERT INTO people (name, email, email_verified) VALUES ('Ama', 'ama@example.com', true)"
  )

  await expect(
    auth.api.requestPasswordReset({ body: { email: "ama@example.com" } })
  ).rejects.toMatchObject({ body: { code: "RESET_PASSWORD_DISABLED" } })
  expect(transport.sent).toEqual([])

  const { options, rateLimit } = await auth.$context

  expect(options.verification).toBeUndefined()
  expect(options.rateLimit).toBeUndefined()
  expect(rateLimit.storage).toBe("memory")
})
