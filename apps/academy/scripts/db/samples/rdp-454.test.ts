import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"

import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
  testDatabaseUrl,
} from "@/db/testing"
import { linksFrom } from "@/server/linked/links"
import { readFinished } from "@/server/linked/read-finished"
import { approvePhase } from "@/server/phases/decide-phase"
import { readPhase } from "@/server/phases/read-phase"
import { createFakeTransport } from "@imhogen/engine/email"

import { withSamples } from "../all-samples"
import { mensahBonsu } from "../seed-data"
import { seed } from "../seed-users"
import {
  APPROVED_LINE,
  finishedPeelerLine,
  layoutLead,
  OPEN_LINE,
  peelerLead,
} from "./rdp-454"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 180_000 })

const database = createTestDatabase()

const all = withSamples([finishedPeelerLine])

beforeAll(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  await seed(testDatabaseUrl(), all)
})

afterAll(async () => {
  await database.pool.end()
})

const rowsFor = async <Row extends object>(text: string, values: string[]) =>
  (await database.pool.query<Row>(text, values)).rows

const idOf = async (table: "projects" | "people", value: string) =>
  (
    await rowsFor<{ id: string }>(
      table === "projects"
        ? "SELECT id FROM projects WHERE request_id = $1"
        : "SELECT id FROM people WHERE email = $1",
      [value]
    )
  )[0]!.id

async function lineOf(requestId: string, leader: string) {
  const id = await idOf("projects", requestId)
  const [linked] = await linksFrom(database, id)

  return {
    id,
    ctx: { database, actor: await idOf("people", leader) },
    machine: linked!.project,
  }
}

const statesOf = (projectId: string) =>
  rowsFor<{ workbook: string; state: string }>(
    "SELECT workbook, state FROM project_phases WHERE project_id = $1 ORDER BY workbook",
    [projectId]
  )

describe("the lines whose peeler is designed in a project of its own", () => {
  it("has one with an open layout and a finished machine", async () => {
    const { id, ctx, machine } = await lineOf(OPEN_LINE, peelerLead.email)

    expect(await statesOf(id)).toEqual([
      { workbook: "03C", state: "approved" },
      { workbook: "03D", state: "approved" },
      { workbook: "03E", state: "approved" },
      { workbook: "03F", state: "open" },
    ])
    expect(machine.status).toBe("completed")

    const page = await readFinished({
      ctx,
      input: { projectId: id, resultId: "EQ-02" },
    })

    expect(page).toMatchObject({
      size: { length: 820, width: 660, height: 910, dryMass: 57.6 },
      planned: { length: 1800, width: 1000, height: 1350, dryMass: 380 },
      cost: 4125,
      layoutState: "Not placed yet",
    })
    expect(page.parts).toHaveLength(18)

    // Everything but the row of the machine and the signatures.
    const { screens, checks, releases } = await readPhase({
      ctx,
      input: { projectId: id, workbook: "03F" },
    })

    expect(screens.map(({ toolId, wrong }) => [toolId, wrong > 0])).toEqual([
      ["03F-P6.1", true],
      ["03F-P6.2", false],
      ["03F-P6.3", false],
    ])
    expect(checks.filter(({ problem }) => problem)).toEqual([])
    expect(releases.every(({ isChecked }) => isChecked)).toBe(true)
  })

  it("has one with an approved layout, whose machine only waits for the final approval", async () => {
    const { id, ctx, machine } = await lineOf(APPROVED_LINE, layoutLead.email)

    expect((await statesOf(id)).at(-2)).toEqual({
      workbook: "03F",
      state: "approved",
    })
    expect((await statesOf(id)).at(-1)).toEqual({
      workbook: "03G",
      state: "open",
    })

    const at = { projectId: machine.id, workbook: "02G" as const }
    const { waitingId, checks } = await readPhase({ ctx, input: at })

    expect(checks.filter(({ problem }) => problem)).toEqual([])

    const everything = async () => ({
      projects: await rowsFor(
        "SELECT id, status FROM projects ORDER BY id",
        []
      ),
      records: await rowsFor(
        "SELECT id, state, payload FROM tool_records ORDER BY id",
        []
      ),
      requests: await rowsFor("SELECT id FROM phase_change_requests", []),
      bell: await rowsFor("SELECT id FROM notifications ORDER BY id", []),
    })

    const before = await everything()

    // Seeding twice changes nothing.
    await seed(testDatabaseUrl(), all)
    expect(await everything()).toEqual(before)
    expect((await readPhase({ ctx, input: at })).waitingId).toBe(waitingId)

    await approvePhase({
      ctx: {
        database,
        actor: await idOf("people", mensahBonsu.email),
        transport: createFakeTransport(),
      },
      input: { ...at, submissionId: waitingId! },
    })

    expect(
      await rowsFor(
        "SELECT affected_ids, status FROM phase_change_requests WHERE project_id = $1",
        [id]
      )
    ).toEqual([{ affected_ids: "EQ-02", status: "requested" }])
  })
})
