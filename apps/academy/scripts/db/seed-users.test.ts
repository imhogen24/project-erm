import { afterAll, beforeEach, describe, expect, it } from "vitest"

import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
  testDatabaseUrl,
} from "@/db/testing"

import { seed } from "./seed-users"

const database = createTestDatabase()

beforeEach(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
})

afterAll(async () => {
  await database.pool.end()
})

async function rowsOf(query: string) {
  const { rows } = await database.pool.query(query)

  return rows
}

const seeded = async () => ({
  people: await rowsOf("SELECT * FROM people ORDER BY id"),
  workspaces: await rowsOf("SELECT * FROM workspaces ORDER BY id"),
  members: await rowsOf(
    "SELECT * FROM workspace_members ORDER BY workspace_id, person_id"
  ),
  log: await rowsOf("SELECT * FROM workspace_log ORDER BY id"),
  notifications: await rowsOf("SELECT * FROM notifications ORDER BY id"),
})

describe("seed", () => {
  it("adds two people and a workspace on each plan, with both in each", async () => {
    await seed(testDatabaseUrl())

    expect(await rowsOf("SELECT name FROM people ORDER BY name")).toEqual([
      { name: "Esi Mansah" },
      { name: "Kwaku Boateng" },
      { name: "System" },
    ])
    expect(
      await rowsOf(
        `SELECT w.name, w.plan, owner.name AS owner, member.name AS member
         FROM workspaces w
         JOIN workspace_members o ON o.workspace_id = w.id AND o.role = 'owner'
         JOIN people owner ON owner.id = o.person_id
         JOIN workspace_members m ON m.workspace_id = w.id AND m.role = 'member'
         JOIN people member ON member.id = m.person_id
         ORDER BY w.plan`
      )
    ).toEqual([
      {
        name: "KNUST MechEng Capstone 2026",
        plan: "academy_free",
        owner: "Kwaku Boateng",
        member: "Esi Mansah",
      },
      {
        name: "KNUST Cassava Line 2026",
        plan: "capstone_pro",
        owner: "Esi Mansah",
        member: "Kwaku Boateng",
      },
      {
        name: "KNUST Solar Drying Lab",
        plan: "studio_ai",
        owner: "Kwaku Boateng",
        member: "Esi Mansah",
      },
    ])
  })

  it("changes nothing when it runs again", async () => {
    await seed(testDatabaseUrl())

    const first = await seeded()

    await seed(testDatabaseUrl())

    expect(await seeded()).toEqual(first)
  })

  it("refuses a database that is not local", async () => {
    const remote = new URL(testDatabaseUrl())

    remote.hostname = "db.example.com"

    await expect(seed(remote.toString())).rejects.toThrow(
      "Refusing to seed a database that is not local: db.example.com"
    )
  })
})
