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
  profiles: await rowsOf("SELECT * FROM person_profiles ORDER BY person_id"),
  log: await rowsOf("SELECT * FROM workspace_log ORDER BY id"),
  notifications: await rowsOf("SELECT * FROM notifications ORDER BY id"),
})

describe("seed", () => {
  it("adds three students and a lecturer, who can sign in, and nobody twice", async () => {
    await seed(testDatabaseUrl())
    await seed(testDatabaseUrl())

    const { rows } = await database.pool.query(
      "SELECT name, email, account_type FROM people WHERE name <> 'System' ORDER BY email"
    )

    expect(rows).toEqual([
      {
        name: "Yaw Frimpong",
        email: "analysis.eng@university.example",
        account_type: "client",
      },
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

  it("adds each workspace with its plan and people, and Esi joins her own first", async () => {
    await seed(testDatabaseUrl())

    expect(
      await rowsOf(
        `SELECT person.name AS person, m.role, w.name, w.plan
         FROM workspace_members m
         JOIN workspaces w ON w.id = m.workspace_id
         JOIN people person ON person.id = m.person_id
         ORDER BY person.name, m.joined_at`
      )
    ).toEqual([
      {
        person: "Dr. K. Mensah-Bonsu",
        role: "owner",
        name: "Mensah-Bonsu Capstone Teams 2026",
        plan: "academy_free",
      },
      {
        person: "Esi Mansah",
        role: "owner",
        name: "Cassava Processing Group 2026",
        plan: "capstone_pro",
      },
      {
        person: "Esi Mansah",
        role: "member",
        name: "KNUST MechEng Capstone 2026",
        plan: "academy_free",
      },
      {
        person: "Kwaku Boateng",
        role: "owner",
        name: "KNUST MechEng Capstone 2026",
        plan: "academy_free",
      },
    ])
  })

  it("sets up everyone but Yaw, all at KNUST, Mechanical", async () => {
    await seed(testDatabaseUrl())

    const knust = {
      university: "KNUST — Kwame Nkrumah Univ. of Science & Tech",
      department: "Mechanical",
    }

    expect(
      await rowsOf(
        `SELECT person.name, p.persona, p.university, p.department
         FROM person_profiles p JOIN people person ON person.id = p.person_id
         ORDER BY person.name`
      )
    ).toEqual([
      { name: "Dr. K. Mensah-Bonsu", persona: "lecturer", ...knust },
      { name: "Esi Mansah", persona: "student", ...knust },
      { name: "Kwaku Boateng", persona: "student", ...knust },
    ])
  })

  it("leaves one unread notification, Esi's", async () => {
    await seed(testDatabaseUrl())

    expect(
      await rowsOf(
        `SELECT person.name, n.title, n.read_at
         FROM notifications n JOIN people person ON person.id = n.person_id`
      )
    ).toEqual([
      {
        name: "Esi Mansah",
        title: "You were added to KNUST MechEng Capstone 2026",
        read_at: null,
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
