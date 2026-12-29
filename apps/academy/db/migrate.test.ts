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

describe("the migration for drafts of a chapter", () => {
  const older = new URL(testDatabaseUrl())

  older.pathname = `${older.pathname}_before_drafts`

  const olderUrl = older.toString()

  const dropOlder = () =>
    server.pool.query(`DROP DATABASE IF EXISTS "${databaseNameOf(olderUrl)}"`)

  it("keeps the requests and suggestions there are, and still takes one at a time", async () => {
    await dropOlder()
    await createDatabaseIfMissing(olderUrl)

    const before = createDatabase(olderUrl)
    const folder = migrationsBefore("0044_chapter_drafts")

    try {
      await migrate(before, {
        migrationsFolder: folder,
        migrationsSchema,
        migrationsTable,
      })
      await before.pool.query(`
        WITH person AS (
          INSERT INTO people (name, email) VALUES ('Kwaku', 'kwaku@example.com') RETURNING id
        ), project AS (
          INSERT INTO projects (name, request_id, service_track) VALUES ('Machine', 'product', 'AC-PD') RETURNING id
        ), minutes AS (
          INSERT INTO meeting_minutes (project_id, form, title, created_by, created_at, saved_at)
          SELECT project.id, 'MIN_TEAM_SYNC', 'Huddle', person.id, now(), now() FROM person, project RETURNING id
        ), request AS (
          INSERT INTO ai_requests (project_id, purpose, minutes_id, asked_by, asked_at, model)
          SELECT project.id, 'minutes', minutes.id, person.id, now(), 'fake' FROM person, project, minutes RETURNING id
        )
        INSERT INTO ai_suggestions (request_id, minutes_id, place, table_key, cells, held, quote)
        SELECT request.id, minutes.id, 0, 'tasks', '{}', '{}', 'Weigh the drum' FROM request, minutes`)

      const all = () =>
        before.pool.query(
          "SELECT r.state, r.purpose, s.quote, s.minutes_id = r.minutes_id AS same FROM ai_requests r JOIN ai_suggestions s ON s.request_id = r.id"
        )

      const { rows: held } = await all()

      expect(held).toHaveLength(1)
      await applyMigrations(olderUrl)
      expect((await all()).rows).toEqual(held)

      const again = (purpose: string, toolId: string | null) =>
        before.pool.query(
          "INSERT INTO ai_requests (project_id, purpose, tool_id, asked_by, asked_at, model) SELECT project_id, $1, $2, asked_by, now(), 'fake' FROM ai_requests LIMIT 1",
          [purpose, toolId]
        )

      await expect(again("minutes", null)).rejects.toThrow("one_running")
      await again("chapter_draft", "02G-CH-08")
      await again("chapter_draft", "02G-CH-09")
      await expect(again("chapter_draft", "02G-CH-09")).rejects.toThrow(
        "one_running_on_screen"
      )
    } finally {
      await before.pool.end()
      rmSync(folder, { recursive: true })
      await dropOlder()
    }
  })
})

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

describe("the migration for checks of a screen", () => {
  const older = new URL(testDatabaseUrl())

  older.pathname = `${older.pathname}_before_screen_check`

  const olderUrl = older.toString()

  const dropOlder = () =>
    server.pool.query(`DROP DATABASE IF EXISTS "${databaseNameOf(olderUrl)}"`)

  it("keeps every request and suggestion of minutes and chapters as it was", async () => {
    await dropOlder()
    await createDatabaseIfMissing(olderUrl)

    const before = createDatabase(olderUrl)
    const folder = migrationsBefore("0045_ai_screen_check")

    const rowsOf = async (table: "ai_requests" | "ai_suggestions") => {
      const { rows } = await before.pool.query<{ id: string; state: string }>(
        `SELECT * FROM ${table} ORDER BY id`
      )

      return rows
    }

    try {
      await migrate(before, {
        migrationsFolder: folder,
        migrationsSchema,
        migrationsTable,
      })
      await before.pool.query(`
        WITH person AS (
          INSERT INTO people (name, email) VALUES ('Kwaku', 'kwaku@example.com') RETURNING id
        ), project AS (
          INSERT INTO projects (name, request_id, service_track) VALUES ('Machine', 'product', 'AC-PD') RETURNING id
        ), minutes AS (
          INSERT INTO meeting_minutes (project_id, form, title, created_by, created_at, saved_at)
          SELECT project.id, 'MIN_TEAM_SYNC', 'Week 3', person.id, '2026-12-10T08:00:00Z', '2026-12-10T08:00:00Z' FROM project, person RETURNING id
        ), request AS (
          INSERT INTO ai_requests (project_id, purpose, minutes_id, asked_by, asked_at, state, model, tokens_in, tokens_out)
          SELECT project.id, 'minutes', minutes.id, person.id, '2026-12-10T09:00:00Z', given.state::ai_request_state, 'fake', given.tokens, given.tokens
          FROM project, minutes, person, (VALUES ('running', NULL::int), ('done', 30)) AS given (state, tokens)
          RETURNING id, state
        )
        INSERT INTO ai_suggestions (request_id, minutes_id, place, table_key, row_id, cells, held, quote, state, decided_by, decided_at, accepted_row)
        SELECT request.id, minutes.id, given.place, 'tasks', NULL, '{"task": "Weld the frame"}', '{}', 'Weld the frame', given.state::ai_suggestion_state,
          CASE WHEN given.state <> 'pending' THEN person.id END,
          CASE WHEN given.state <> 'pending' THEN '2026-12-10T10:00:00Z'::timestamptz END,
          CASE WHEN given.state = 'accepted' THEN 'T-001' END
        FROM request, minutes, person, (VALUES (0, 'pending'), (1, 'accepted'), (2, 'rejected'), (3, 'lapsed')) AS given (place, state)
        WHERE request.state = 'done'`)

      await before.pool.query(`
        WITH record AS (
          INSERT INTO tool_records (project_id, tool_id) SELECT id, '02G-CH-08' FROM projects RETURNING id
        ), request AS (
          INSERT INTO ai_requests (project_id, purpose, tool_id, not_read, asked_by, asked_at, state, model)
          SELECT project_id, 'chapter_draft', '02G-CH-08', '[]', asked_by, asked_at, 'done', model FROM ai_requests WHERE state = 'done' RETURNING id
        )
        INSERT INTO ai_suggestions (request_id, record_id, place, table_key, cells, held, quote, sources)
        SELECT request.id, record.id, 0, 'sections', '{"heading": "Tests"}', '{"heading": ""}', 'P6.3 TST-01', '[]' FROM request, record`)

      const requests = await rowsOf("ai_requests")
      const suggestions = await rowsOf("ai_suggestions")

      expect(requests).toHaveLength(3)
      expect(suggestions.map(({ state }) => state).toSorted()).toEqual([
        "accepted",
        "lapsed",
        "pending",
        "pending",
        "rejected",
      ])

      await applyMigrations(olderUrl)

      expect(await rowsOf("ai_requests")).toEqual(requests)
      expect(await rowsOf("ai_suggestions")).toEqual(
        suggestions.map((row) => ({
          ...row,
          second_row_id: null,
          kind: null,
          reason: null,
          mode: "change",
          source: "ai",
          // Of the warnings of a screen (0046_screen_ai_warnings).
          second_table_key: null,
          cell_key: null,
          item_id: null,
          warning_key: null,
          advice: null,
          dismissed_sentence: null,
        }))
      )
    } finally {
      await before.pool.end()
      rmSync(folder, { recursive: true })
      await dropOlder()
    }
  })
})
