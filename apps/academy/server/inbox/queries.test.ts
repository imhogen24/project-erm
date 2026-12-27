import { addComment } from "@imhogen/engine/comments/comments"
import { currentRecordId } from "@imhogen/engine/records/screen"
import { afterAll, expect, it, vi } from "vitest"

import { MASTER_SPEC } from "@/lib/tool-id"
import { createFinalWorld } from "@/server/minutes/testing-final"
import type { Team } from "@/server/phases/testing"
import { NOW } from "@/server/projects/testing"
import { isConfirmedSupervisor } from "@/server/supervisors/confirmed-supervisor"

import { inboxOf } from "./testing"

vi.setConfig({ testTimeout: 60_000 })

const world = createFinalWorld()

const { database } = world

const { read, kinds } = inboxOf(world)

afterAll(async () => {
  await database.pool.end()
})

// Every table with something of a project in it that the inbox reads, and its columns
// that name a row which is copied too.
const copied = {
  projects: ["id"],
  person_project_roles: ["project_id"],
  supervisor_requests: ["id", "project_id"],
  project_calendars: ["id", "project_id"],
  project_calendar_dates: ["calendar_id"],
  project_phases: ["project_id"],
  phase_submissions: ["id", "project_id"],
  tool_records: ["id", "project_id"],
  record_comments: ["id", "record_id", "project_id", "parent_id"],
  notifications: ["id", "record_id", "project_id"],
  meeting_minutes: ["id", "project_id"],
  meeting_minutes_items: ["minutes_id"],
}

// The same project again with other IDs, for the same people.
async function copyAll(number: number) {
  for (const [table, ids] of Object.entries(copied)) {
    const changes = ids.map(
      (id) => `'${id}', md5(t.${id}::text || '${number}')::uuid`
    )

    if (table === "projects") {
      changes.push(`'request_id', t.request_id || '${number}'`)
    }

    // Final minutes take no more lines, so they are final only once those are there.
    if (table === "meeting_minutes") {
      changes.push(
        "'state', 'draft', 'finalized_at', null, 'finalized_by', null"
      )
    }

    await database.pool.query(
      `INSERT INTO ${table} SELECT (jsonb_populate_record(t,
         jsonb_build_object(${changes.join(", ")}))).* FROM first_${table} t`
    )
  }

  await database.pool.query(
    `UPDATE meeting_minutes m
     SET state = t.state, finalized_at = t.finalized_at, finalized_by = t.finalized_by
     FROM first_meeting_minutes t WHERE m.state = 'draft'`
  )
}

async function queriesIn(run: () => Promise<object[] | boolean>) {
  const query = vi.spyOn(database.pool, "query")

  await run()

  const { length } = query.mock.calls

  query.mockRestore()

  return length
}

it("asks the database as often for three projects as for one", async () => {
  const team: Team = await world.setUp()
  const nameOf = async (id: string) => (await world.emailOf(id)).name

  await world.submitted(team)

  const recordId = (await currentRecordId(database, team.id, MASTER_SPEC))!

  for (const [by, to] of [
    [team.lecturer, team.kwaku],
    [team.kwaku, team.lecturer],
  ] as const) {
    await addComment({
      ctx: world.ctx(by),
      input: { recordId, body: `@${await nameOf(to)} which test?` },
    })
  }

  const minutes = await world.completeDraft(team, {
    tasks: [world.task(team.kwaku), world.task(team.lecturer)],
  })

  await world.finalize(team, team.kwaku, minutes)

  const supervisors = ["mention", "minutes", "phase", "task"]

  expect(await kinds(team.lecturer)).toEqual(supervisors)

  const supervisorOnce = await queriesIn(() => read(team.lecturer))

  const check = await queriesIn(() =>
    isConfirmedSupervisor(database, {
      projectId: team.id,
      personId: team.lecturer,
    })
  )

  try {
    for (const table of Object.keys(copied)) {
      await database.pool.query(
        `CREATE TABLE first_${table} AS SELECT * FROM ${table}`
      )
    }

    await copyAll(2)
    await copyAll(3)

    expect(await kinds(team.lecturer)).toEqual(
      supervisors.flatMap((kind) => [kind, kind, kind])
    )
    // Only the check of the supervisor is made for each project, and once.
    expect(await queriesIn(() => read(team.lecturer))).toBe(
      supervisorOnce + 2 * check
    )
  } finally {
    for (const table of Object.keys(copied)) {
      await database.pool.query(`DROP TABLE IF EXISTS first_${table}`)
    }
  }

  // The students of all three, once each phase was sent back.
  await database.pool.query(
    `UPDATE phase_submissions
     SET decision = 'sent_back', decided_at = $1, decided_by = $2, comment = 'Again.'`,
    [NOW, team.lecturer]
  )
  await database.pool.query("UPDATE project_phases SET state = 'open'")

  const students = ["mention", "sent_back", "task"]

  expect(await kinds(team.kwaku)).toEqual(
    students.flatMap((kind) => [kind, kind, kind])
  )

  const three = await queriesIn(() => read(team.kwaku))

  await database.pool.query(
    "UPDATE projects SET status = 'closed' WHERE id <> $1",
    [team.id]
  )
  expect(await kinds(team.kwaku)).toEqual(students)
  expect(await queriesIn(() => read(team.kwaku))).toBe(three)
})
