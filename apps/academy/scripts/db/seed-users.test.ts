import { afterAll, beforeEach, describe, expect, it } from "vitest"

import { createAuth } from "@/server/auth/auth"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
  testDatabaseUrl,
} from "@/db/testing"

import { SEED_PASSWORD, seededPeople } from "./seed-data"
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
  accounts: await rowsOf("SELECT * FROM accounts ORDER BY id"),
  workspaces: await rowsOf("SELECT * FROM workspaces ORDER BY id"),
  members: await rowsOf(
    "SELECT * FROM workspace_members ORDER BY workspace_id, person_id"
  ),
  log: await rowsOf("SELECT * FROM workspace_log ORDER BY id"),
  notifications: await rowsOf("SELECT * FROM notifications ORDER BY id"),
})

describe("seed", () => {
  it("adds two students and a lecturer, who can sign in, and nobody twice", async () => {
    await seed(testDatabaseUrl())
    await seed(testDatabaseUrl())

    const { rows } = await database.pool.query(
      "SELECT name, email, account_type FROM people WHERE name <> 'System' ORDER BY email"
    )

    expect(rows).toEqual([
      {
        name: "Esi Mansah",
        email: "design.lead@university.example",
        account_type: "client",
      },
      {
        name: "Kwaku Boateng",
        email: "student.lead@university.example",
        account_type: "client",
      },
      {
        name: "Dr. K. Mensah-Bonsu",
        email: "supervisor.cl3@university.example",
        account_type: "client",
      },
    ])

    const auth = createAuth(database, {
      secret: "test-secret-test-secret-test-secret-123",
      baseURL: "http://localhost:3001",
    })

    for (const { email } of seededPeople) {
      const { user } = await auth.api.signInEmail({
        body: { email, password: SEED_PASSWORD },
      })

      expect(user.email).toBe(email)
    }
  })

  it("keeps a password already set", async () => {
    await seed(testDatabaseUrl())
    await database.pool.query("UPDATE accounts SET password = 'theirs'")
    await seed(testDatabaseUrl())

    const { rows } = await database.pool.query(
      "SELECT DISTINCT password FROM accounts"
    )

    expect(rows).toEqual([{ password: "theirs" }])
  })

  it("adds a workspace on each plan, with both students in each", async () => {
    await seed(testDatabaseUrl())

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
