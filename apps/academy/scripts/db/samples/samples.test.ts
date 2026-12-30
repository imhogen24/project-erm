import { readFileSync, readdirSync } from "node:fs"
import path from "node:path"

import { afterAll, describe, expect, it, vi } from "vitest"

import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
  testDatabaseUrl,
} from "@/db/testing"

import { withSamples } from "../all-samples"
import { seed } from "../seed-users"
import { samples } from "./index"

// The last test seeds every sample there is, twice. That takes nearly three minutes on a
// quiet computer, and a little more with every new sample.
vi.setConfig({ testTimeout: 480_000 })

const database = createTestDatabase()

afterAll(async () => {
  await database.pool.end()
})

const ids = samples.map(({ project }) => project.requestId)

describe("the samples with a file of their own", () => {
  it("are all in the list, each with the number of its issue", () => {
    const files = readdirSync(import.meta.dirname)
      .map((file) => /^rdp-(\d+)\.ts$/.exec(file)?.[1])
      .filter((number) => number !== undefined)
      .map((number) => `IGA-2026-${number.padStart(3, "0")}`)

    expect(ids.toSorted()).toEqual(files.toSorted())
  })

  // Or that test takes longer with every new sample, until it runs out of time.
  it("are each seeded alone by their own test", () => {
    const seedsAll = readdirSync(import.meta.dirname)
      .filter((file) => /^rdp-\d+\.test\.ts$/.test(file))
      .filter((file) =>
        /\bseed\(testDatabaseUrl\(\)\)|\bwithSamples\(\)/.test(
          readFileSync(path.join(import.meta.dirname, file), "utf8")
        )
      )

    expect(seedsAll).toEqual([])
  })

  it("share no ID, no account and no screen to check with another", () => {
    const { projects, people } = withSamples()

    const all = projects.map(({ requestId }) => requestId)

    const emails = people.map(({ email }) => email)

    expect(new Set(all).size).toBe(all.length)
    expect(new Set(emails).size).toBe(emails.length)

    for (const { previews } of samples) {
      expect(previews).not.toHaveLength(0)

      for (const { loginAs } of previews) {
        expect([undefined, ...emails]).toContain(loginAs)
      }
    }
  })

  it("are made by the seed, which changes nothing when it runs again", async () => {
    const made = async () =>
      (
        await database.pool.query<{ request_id: string }>(
          "SELECT request_id, name, status FROM projects WHERE request_id = ANY($1) ORDER BY request_id",
          [ids]
        )
      ).rows

    await resetTestData(database)
    await restoreSystemPerson(database)
    await seed(testDatabaseUrl())

    const first = await made()

    await seed(testDatabaseUrl())

    expect(first.map((project) => project.request_id)).toEqual(ids.toSorted())
    expect(await made()).toEqual(first)
  })
})
