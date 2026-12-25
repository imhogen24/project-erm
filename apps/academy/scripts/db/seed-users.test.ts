import { afterAll, beforeEach, describe, expect, it } from "vitest"

import { createAuth } from "@/server/auth/auth"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
  testDatabaseUrl,
} from "@/db/testing"

import { SEED_PASSWORD, seedPeople } from "./seed-data/people"
import { seed } from "./seed-users"

const database = createTestDatabase()

beforeEach(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
})

afterAll(async () => {
  await database.pool.end()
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

    for (const { email } of seedPeople) {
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

  it("refuses a database that is not local", async () => {
    const remote = new URL(testDatabaseUrl())

    remote.hostname = "db.example.com"

    await expect(seed(remote.toString())).rejects.toThrow(
      "Refusing to seed a database that is not local: db.example.com"
    )
  })
})
