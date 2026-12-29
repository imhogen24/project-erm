import { afterAll, expect, it } from "vitest"

import { createTestDatabase } from "@/db/testing"

import { includesImport, requireImport } from "./data-import"

const database = createTestDatabase()

afterAll(async () => {
  await database.pool.end()
})

it("refuses the import where the button is hidden for want of a workspace", async () => {
  const nowhere = crypto.randomUUID()

  expect(await includesImport(database, nowhere)).toBe(false)
  await expect(requireImport(database, nowhere)).rejects.toMatchObject({
    code: "NOT_FOUND",
  })
})
