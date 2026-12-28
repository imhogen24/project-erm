import { afterAll, beforeAll, expect, it, vi } from "vitest"

import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
  testDatabaseUrl,
} from "@/db/testing"
import { readCompleteness } from "@/server/phases/read-completeness"
import { readTeam } from "@/server/projects/read-team"

import { withSamples } from "../all-samples"
import { seed } from "../seed-users"
import { checkedSlicer } from "./rdp-462"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 })

const database = createTestDatabase()

const all = withSamples([checkedSlicer])

beforeAll(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  await seed(testDatabaseUrl(), all)
})

afterAll(async () => {
  await database.pool.end()
})

async function seen() {
  const { rows } = await database.pool.query<{ actor: string; id: string }>(
    `SELECT people.id AS actor, projects.id FROM people, projects
     WHERE people.email = 'check.lead@university.example'
     AND projects.request_id = 'IGA-2026-462'`
  )

  const { actor, id: projectId } = rows[0]!
  const ctx = { database, actor }

  return {
    team: await readTeam({ ctx, input: { projectId } }),
    check: await readCompleteness({
      ctx,
      input: { projectId, workbook: "02A" },
    }),
  }
}

it("has its co-supervisor on the team", async () => {
  const { team } = await seen()

  expect(team.coSupervisors).toMatchObject([
    {
      name: "Dr. Yaw Boadu",
      email: "co.supervisor@university.example",
      title: "Senior Lecturer",
      status: "accepted",
    },
  ])
  expect(team.may.inviteCoSupervisor).toBe(true)
})

it("has exactly the gaps the completeness check shows", async () => {
  const { check } = await seen()

  expect(check.missing.map(({ answer, problem }) => [answer, problem])).toEqual(
    [
      ["Success Criteria", "Required"],
      ["Master design specification, DS-004, Unit", "Required"],
      ["-", "Not started"],
    ]
  )

  expect(check.worthALook.map(({ what }) => what)).toEqual(
    expect.arrayContaining([
      'Background Context: says "TBD"',
      "System boundary & context diagram: empty",
      "Comment by Dr. Yaw Boadu on DS-004",
    ])
  )
})

it("stays the same when it is seeded again", async () => {
  const first = await seen()

  await seed(testDatabaseUrl(), all)
  expect(await seen()).toEqual(first)
})
