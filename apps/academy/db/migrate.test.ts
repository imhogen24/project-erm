import {
  cpSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"

import { migrate } from "drizzle-orm/node-postgres/migrator"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { z } from "zod"

import { createDatabaseIfMissing } from "./create-database"
import { createDatabase, type Database } from "./index"
import { applyMigrations } from "./migrate"
import { migrationsSchema, migrationsTable } from "./migration-history"
import { databaseNameOf, maintenanceUrl } from "./test-workers"
import { testDatabaseUrl } from "./testing"

// Each test applies every migration to a new database, so they get slower with
// every migration.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 })

// A database of this file's own, made empty as on a new computer.
const url = new URL(testDatabaseUrl())

url.pathname = `${url.pathname}_empty`

const empty = url.toString()

const server = createDatabase(maintenanceUrl(empty))

let database: Database

// pool.end() answers before its connections have closed. WITH (FORCE) would
// kill one still closing, an error nobody catches; without it Postgres waits
// for them to leave.
function drop() {
  return server.pool.query(`DROP DATABASE IF EXISTS "${databaseNameOf(empty)}"`)
}

async function schemas() {
  const { rows } = await database.pool.query<{ name: string }>(
    "SELECT nspname AS name FROM pg_namespace WHERE nspname LIKE '%migrations' OR nspname = 'drizzle'"
  )

  return rows.map((row) => row.name)
}

beforeAll(async () => {
  await drop()
  await createDatabaseIfMissing(empty)
  await applyMigrations(empty)
  database = createDatabase(empty)
})

afterAll(async () => {
  await database.pool.end()
  await drop()
  await server.pool.end()
})

describe("Academy's migrations on an empty database", () => {
  it("make the reserved System person, and nobody else", async () => {
    const { rows } = await database.pool.query(
      "SELECT id, name, email FROM people"
    )

    expect(rows).toEqual([
      {
        id: "00000000-0000-4000-8000-000000000001",
        name: "System",
        email: "system@erm.invalid",
      },
    ])
  })

  it("keep their history in academy_migrations only, one row per migration", async () => {
    const journal = z
      .object({ entries: z.array(z.unknown()) })
      .parse(
        JSON.parse(readFileSync("./db/migrations/meta/_journal.json", "utf8"))
      )

    const { rows } = await database.pool.query<{ count: number }>(
      "SELECT count(*)::int AS count FROM academy_migrations.__drizzle_migrations"
    )

    expect(rows[0]!.count).toBe(journal.entries.length)
    expect(await schemas()).toEqual(["academy_migrations"])
  })

  it("change nothing when applied again", async () => {
    await expect(applyMigrations(empty)).resolves.toBeUndefined()

    const { rows } = await database.pool.query("SELECT 1 FROM people")

    expect(rows).toHaveLength(1)
  })
})

// The migrations as they were before one of them, in a folder of their own.
function migrationsBefore(tag: string) {
  const folder = mkdtempSync(path.join(tmpdir(), "academy-migrations-"))

  cpSync("./db/migrations", folder, { recursive: true })

  const journalFile = path.join(folder, "meta/_journal.json")

  const journal = z
    .looseObject({ entries: z.array(z.looseObject({ tag: z.string() })) })
    .parse(JSON.parse(readFileSync(journalFile, "utf8")))

  const at = journal.entries.findIndex((entry) => entry.tag === tag)

  writeFileSync(
    journalFile,
    JSON.stringify({ ...journal, entries: journal.entries.slice(0, at) })
  )

  return folder
}

describe("the migration that stores phases", () => {
  const older = new URL(testDatabaseUrl())

  older.pathname = `${older.pathname}_before_phases`

  const olderUrl = older.toString()

  const dropOlder = () =>
    server.pool.query(`DROP DATABASE IF EXISTS "${databaseNameOf(olderUrl)}"`)

  it("opens the first phase of each project that was ready, on any route, and of no other", async () => {
    await dropOlder()
    await createDatabaseIfMissing(olderUrl)

    const before = createDatabase(olderUrl)
    const folder = migrationsBefore("0005_phases")

    try {
      await migrate(before, {
        migrationsFolder: folder,
        migrationsSchema,
        migrationsTable,
      })
      await before.pool.query(`
        WITH person AS (
          INSERT INTO people (name, email) VALUES ('Kwaku', 'kwaku@example.com') RETURNING id
        ), workspace AS (
          INSERT INTO workspaces (name, created_by) SELECT 'Capstone', id FROM person RETURNING id
        ), project AS (
          INSERT INTO projects (name, request_id, service_track) VALUES
            ('Machine', 'product', 'AC-PD'), ('Layout', 'process', 'AC-PR-A'),
            ('Flour line', 'line', 'AC-PR-B'), ('Dryer', 'research', 'AC-RD'),
            ('Not ready', 'waiting', 'AC-PD'), ('Changed route', 'moved', 'AC-PD')
          RETURNING id, request_id
        )
        INSERT INTO project_details (project_id, workspace_id, problem_statement, academic_level, defence_date, duration_weeks, output, research_first, team_kind, ready_at, first_ready_at)
        SELECT project.id, workspace.id, repeat('A problem to solve. ', 3), 'final_year_capstone', '2027-04-15', 16, 'machine', false, 'independent',
          CASE WHEN request_id IN ('waiting', 'moved') THEN NULL ELSE '2026-12-10T09:00:00Z'::timestamptz END,
          CASE WHEN request_id = 'waiting' THEN NULL ELSE '2026-12-10T09:00:00Z'::timestamptz END
        FROM project, workspace`)
      await applyMigrations(olderUrl)

      const { rows: phases } = await before.pool.query(
        `SELECT p.request_id, f.workbook, f.state, f.opened_at, f.approved_at
         FROM project_phases f JOIN projects p ON p.id = f.project_id
         ORDER BY f.workbook`
      )

      const opened = {
        state: "open",
        opened_at: new Date("2026-12-10T09:00:00Z"),
        approved_at: null,
      }

      expect(phases).toEqual([
        { request_id: "product", workbook: "02A", ...opened },
        { request_id: "process", workbook: "03A", ...opened },
        { request_id: "line", workbook: "03C", ...opened },
        { request_id: "research", workbook: "04A", ...opened },
      ])

      const { rows: lines } = await before.pool.query(
        "SELECT field, new_value FROM audit_log ORDER BY field"
      )

      expect(lines).toEqual(
        ["02A", "03A", "03C", "04A"].map((workbook) => ({
          field: `phase.${workbook}`,
          new_value: "open",
        }))
      )
    } finally {
      await before.pool.end()
      rmSync(folder, { recursive: true })
      await dropOlder()
    }
  })
})
