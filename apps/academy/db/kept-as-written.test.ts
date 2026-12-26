import { afterAll, beforeEach, describe, expect, it } from "vitest"

import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "./testing"

const database = createTestDatabase()

async function insert(text: string, values: string[]) {
  const { rows } = await database.pool.query<{ id: string }>(
    `${text} RETURNING id`,
    values
  )

  return rows[0]!.id
}

let person: string

let project: string

beforeEach(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  person = await insert("INSERT INTO people (name, email) VALUES ($1, $2)", [
    "Ama",
    "ama@example.com",
  ])
  project = await insert(
    "INSERT INTO projects (name, request_id, service_track) VALUES ($1, $2, $3)",
    ["Cassava peeler", "peeler", "AC-PD"]
  )
})

afterAll(async () => {
  await database.pool.end()
})

async function rowOf(table: string, id: string) {
  const { rows } = await database.pool.query(
    `SELECT * FROM ${table} WHERE id = $1`,
    [id]
  )

  return rows[0]
}

describe.each([
  {
    table: "audit_log",
    add: () =>
      insert(
        "INSERT INTO audit_log (project_id, actor_id, action, field) VALUES ($1, $2, 'updated', 'status')",
        [project, person]
      ),
    change: "field = 'name'",
  },
  {
    table: "access_log",
    add: () =>
      insert(
        "INSERT INTO access_log (actor_id, action, person_id, email) VALUES ($1, 'signed_in', $1, $2)",
        [person, "ama@example.com"]
      ),
    change: "email = 'kofi@example.com'",
  },
  {
    table: "workspace_log",
    add: async () => {
      const workspace = await insert(
        "INSERT INTO workspaces (name, created_by) VALUES ($1, $2)",
        ["KNUST MechEng Capstone 2026", person]
      )

      return insert(
        "INSERT INTO workspace_log (workspace_id, actor_id, action) VALUES ($1, $2, 'created')",
        [workspace, person]
      )
    },
    change: "action = 'plan_changed'",
  },
  {
    // About an account, so it has no group and no request.
    table: "supervisor_log",
    add: () =>
      insert(
        "INSERT INTO supervisor_log (actor_id, action, person_id) VALUES ($1, 'account_made_lecturer', $1)",
        [person]
      ),
    change: "action = 'group_added'",
  },
])("a line in $table", ({ table, add, change }) => {
  it("cannot be changed", async () => {
    const id = await add()
    const before = await rowOf(table, id)

    await expect(
      database.pool.query(`UPDATE ${table} SET ${change} WHERE id = $1`, [id])
    ).rejects.toThrow(`${table} lines cannot be changed or deleted`)
    expect(await rowOf(table, id)).toEqual(before)
  })

  it("cannot be deleted", async () => {
    const id = await add()

    await expect(
      database.pool.query(`DELETE FROM ${table} WHERE id = $1`, [id])
    ).rejects.toThrow(`${table} lines cannot be changed or deleted`)
    expect(await rowOf(table, id)).toBeDefined()
  })
})

describe("a notification", () => {
  let id: string

  beforeEach(async () => {
    id = await insert(
      "INSERT INTO notifications (person_id, kind, title, path) VALUES ($1, 'added_to_workspace', $2, '/')",
      [person, "You were added"]
    )
  })

  const set = (change: string) =>
    database.pool.query(`UPDATE notifications SET ${change} WHERE id = $1`, [
      id,
    ])

  it("can be marked read, once", async () => {
    await set("read_at = now()")

    expect(await rowOf("notifications", id)).toMatchObject({
      read_at: expect.any(Date),
    })
    await expect(set("read_at = now()")).rejects.toThrow(
      "notifications can only be marked read"
    )
    await expect(set("read_at = NULL")).rejects.toThrow(
      "notifications can only be marked read"
    )
  })

  it.each(["title = 'Other'", "title = 'Other', read_at = now()"])(
    "cannot be changed with %s",
    async (change) => {
      await expect(set(change)).rejects.toThrow(
        "notifications can only be marked read"
      )
      expect(await rowOf("notifications", id)).toMatchObject({
        title: "You were added",
        read_at: null,
      })
    }
  )

  it("cannot be deleted", async () => {
    await expect(
      database.pool.query("DELETE FROM notifications WHERE id = $1", [id])
    ).rejects.toThrow("notifications cannot be deleted")
    expect(await rowOf("notifications", id)).toBeDefined()
  })
})
