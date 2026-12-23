import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"

import { createTestDatabase, resetTestData } from "@/db/testing"
import { createAuth } from "@/server/auth/auth"
import { tools } from "@imhogen/engine/tools/registry"
import { registerAllTools } from "@/workbooks"

import { emailOf, staff } from "./seed-data/people"
import { projects as seedProjects, toolProjectName } from "./seed-data/projects"
import { seed } from "./seed-users"

// Seeding again over a seeded database, kept apart from seed-users.test.ts
// so the two files, each seeding once, run side by side.
registerAllTools(tools)

vi.setConfig({ testTimeout: 30_000, hookTimeout: 120_000 })

const database = createTestDatabase()

const auth = createAuth(database, {
  secret: "test-secret-test-secret-test-secret-123",
  baseURL: "http://localhost:3000",
})

const url = process.env.TEST_DATABASE_URL!

const PEOPLE = staff.length + 1

const FILL_IN = toolProjectName("Tier_1", "open")

async function count(
  table: "people" | "projects" | "person_project_roles" | "person_company_roles"
) {
  const { rows } = await database.pool.query<{ n: string }>(
    `SELECT count(*) AS n FROM ${table}`
  )

  return Number(rows[0]!.n)
}

async function projectIdOf(name: string) {
  const { rows } = await database.pool.query<{ id: string }>(
    "SELECT id FROM projects WHERE name = $1",
    [name]
  )

  return rows[0]!.id
}

afterAll(async () => {
  await database.pool.end()
})

describe("seeding again", () => {
  // From a fresh seed, which nobody has signed in to, so a person can be
  // deleted outright.
  beforeAll(async () => {
    await resetTestData(database)
    await seed(url)
  })

  it("changes nothing and creates no one", async () => {
    const roles = await count("person_project_roles")
    const created = await seed(url)

    expect(created).toEqual([])
    expect(await count("projects")).toBe(seedProjects.length)
    expect(await count("people")).toBe(PEOPLE)
    expect(await count("person_project_roles")).toBe(roles)
  })

  it("adds back only a person who was deleted", async () => {
    // Pick a seeded staff person with no submitted tool records, so they can be
    // deleted outright (the marketing lead used to be safe, but seeds evolve).
    const { rows } = await database.pool.query<{ email: string }>(
      `SELECT p.email
       FROM people p
       WHERE p.email <> 'admin@imhogen.com'
         AND NOT EXISTS (
           SELECT 1 FROM tool_records tr WHERE tr.submitted_by = p.id
         )
       ORDER BY p.email
       LIMIT 1`
    )

    const email = rows[0]!.email
    const role = staff.find((person) => emailOf(person.handle) === email)!.role

    await database.pool.query("DELETE FROM people WHERE email = $1", [email])

    const created = await seed(url)

    expect(created).toEqual([{ role, email }])
    expect(await count("people")).toBe(PEOPLE)
  })

  it("gives back a lost password, a lost role and a lost qualification", async () => {
    const roles = await count("person_project_roles")
    const qualifications = await count("person_company_roles")
    const email = emailOf("pm")

    await database.pool.query(
      "DELETE FROM accounts WHERE person_id = (SELECT id FROM people WHERE email = $1)",
      [email]
    )
    await database.pool.query(
      "DELETE FROM person_project_roles WHERE person_id = (SELECT id FROM people WHERE email = $1)",
      [email]
    )
    await database.pool.query(
      "DELETE FROM person_company_roles WHERE person_id = (SELECT id FROM people WHERE email = $1)",
      [email]
    )

    expect(await seed(url)).toEqual([])
    expect(await count("people")).toBe(PEOPLE)
    expect(await count("person_project_roles")).toBe(roles)
    expect(await count("person_company_roles")).toBe(qualifications)

    const result = await auth.api.signInEmail({
      body: { email, password: "password" },
    })

    expect(result.user.email).toBe(email)
  })

  it("leaves a record someone is working on alone", async () => {
    const project = await projectIdOf(FILL_IN)

    await database.pool.query(
      "UPDATE tool_records SET state = 'draft' WHERE tool_id = 'D1.2' AND project_id = $1",
      [project]
    )
    await seed(url)

    const { rows } = await database.pool.query<{ state: string }>(
      "SELECT state FROM tool_records WHERE tool_id = 'D1.2' AND project_id = $1",
      [project]
    )

    expect(rows).toEqual([{ state: "draft" }])
  })
})

describe("seeding a database that is not local", () => {
  beforeAll(async () => {
    await resetTestData(database)
  })

  it("stops with a clear message and writes nothing", async () => {
    const remote = new URL(url)

    remote.hostname = "db.example.com"

    await expect(seed(remote.toString())).rejects.toThrow(/not local/)

    expect(await count("people")).toBe(0)
    expect(await count("projects")).toBe(0)
  })
})
