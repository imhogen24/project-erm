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
  {
    table: "voucher_history",
    add: async () => {
      const group = await insert(
        "INSERT INTO supervisor_groups (kind, university, department, email_domains, created_by) VALUES ('department', 'KNUST', 'Mechanical', '{uni.example}', $1)",
        [person]
      )

      const voucher = await insert(
        "INSERT INTO vouchers (dialog_id, code, group_id, teams, amount_pesewas, payment_reference, paid_on, last_day, created_by) VALUES (gen_random_uuid(), 'K7QW4MZT9RXA', $1, 10, 150000, 'BANK-1', '2027-01-12', '2027-08-31', $2)",
        [group, person]
      )

      return insert(
        "INSERT INTO voucher_history (voucher_id, actor_id, action) VALUES ($1, $2, 'created')",
        [voucher, person]
      )
    },
    change: "action = 'stopped'",
  },
  {
    table: "app_feedback_history",
    add: async () => {
      const feedback = await insert(
        "INSERT INTO app_feedback (form_id, person_id, role, part, rating, works_well, to_improve) VALUES (gen_random_uuid(), $1, 'student', 'research', 4, 'The checks', '')",
        [person]
      )

      return insert(
        "INSERT INTO app_feedback_history (feedback_id, actor_id, action) VALUES ($1, $2, 'sent')",
        [feedback, person]
      )
    },
    change: "action = 'reviewed'",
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

describe("a kept version of a phase", () => {
  let version: string

  const keep = async (number: number) => {
    const submission = await insert(
      `INSERT INTO phase_submissions (project_id, workbook, submitted_by, submitted_at, decision, decided_by, decided_at, check_results, limit_values)
       VALUES ($1, '02A', $2, now(), 'approved', $2, now(), '[]', '{}')`,
      [project, person]
    )

    return insert(
      `INSERT INTO phase_versions (project_id, workbook, number, submission_id, kept_at)
       VALUES ($1, '02A', ${number}, $2, now())`,
      [project, submission]
    )
  }

  beforeEach(async () => {
    await database.pool.query(
      "INSERT INTO project_phases (project_id, workbook, opened_at) VALUES ($1, '02A', now())",
      [project]
    )

    const record = await insert(
      "INSERT INTO tool_records (project_id, tool_id, payload) VALUES ($1, '02A-P1.1', '{}')",
      [project]
    )

    version = await keep(1)
    await database.pool.query(
      `INSERT INTO phase_version_records (version_id, tool_id, record_id, payload, submitted_by, submitted_at, approved_by, approved_at)
       VALUES ($1, '02A-P1.1', $2, '{"a": 1}', $3, now(), $3, now())`,
      [version, record, person]
    )
  })

  it.each([
    "UPDATE phase_versions SET number = 5",
    "UPDATE phase_versions SET kept_at = now()",
    "DELETE FROM phase_versions",
  ])("refuses %s", async (change) => {
    await expect(database.pool.query(change)).rejects.toThrow(
      "phase_versions lines cannot be changed or deleted"
    )
    expect(await rowOf("phase_versions", version)).toMatchObject({ number: 1 })
  })

  it.each([
    "UPDATE phase_version_records SET payload = '{}'",
    "DELETE FROM phase_version_records",
  ])("refuses %s", async (change) => {
    await expect(database.pool.query(change)).rejects.toThrow(
      "phase_version_records lines cannot be changed or deleted"
    )

    const { rows } = await database.pool.query(
      "SELECT payload FROM phase_version_records"
    )

    expect(rows).toEqual([{ payload: { a: 1 } }])
  })

  it("has each number once", async () => {
    await expect(keep(1)).rejects.toThrow("phase_versions_number_unique")
    await expect(keep(2)).resolves.toBeDefined()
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
