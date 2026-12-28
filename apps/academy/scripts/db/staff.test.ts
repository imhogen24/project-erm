import { execFile } from "node:child_process"
import path from "node:path"
import { promisify } from "node:util"

import { afterAll, beforeEach, expect, it } from "vitest"

import { people, personCompanyRoles } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
  testDatabaseUrl,
} from "@/db/testing"

const database = createTestDatabase()

const app = path.resolve(import.meta.dirname, "../..")

const EMAIL = "efua@imhogen.example"

// The command as package.json has it. Answers the last line it prints.
async function staff(...given: string[]) {
  const { stdout } = await promisify(execFile)(
    path.resolve(app, "../../node_modules/.bin/tsx"),
    ["scripts/db/staff.ts", ...given],
    { cwd: app, env: { ...process.env, DATABASE_URL: testDatabaseUrl() } }
  )

  return stdout.trim().split("\n").at(-1)
}

const roles = async () =>
  (await database.select().from(personCompanyRoles))
    .map(({ role }) => role)
    .toSorted()

beforeEach(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  await database
    .insert(people)
    .values({ name: "Efua Sackey", email: EMAIL, emailVerified: true })
})

afterAll(async () => {
  await database.pool.end()
})

it("adds IMHOGEN staff without a new argument, and finance staff with it", async () => {
  expect(await staff("add", EMAIL)).toBe(`${EMAIL} is now IMHOGEN staff.`)
  expect(await roles()).toEqual(["IMHOGEN"])

  expect(await staff("add", EMAIL, "finance")).toBe(
    `${EMAIL} is now finance staff.`
  )
  expect(await roles()).toEqual(["Finance", "IMHOGEN"])

  expect(await staff("remove", EMAIL)).toBe(
    `${EMAIL} is no longer IMHOGEN staff.`
  )
  expect(await roles()).toEqual(["Finance"])

  await expect(staff("add", EMAIL, "financ")).rejects.toMatchObject({
    code: 1,
    stderr: expect.stringContaining("Usage:"),
  })
  expect(await roles()).toEqual(["Finance"])
}, 60_000)
