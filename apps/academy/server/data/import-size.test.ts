import type { JsonObject } from "@imhogen/engine/db/schema"
import { getTool } from "@imhogen/engine/tools/registry"
import { and, eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import { projectPhases, projects, toolRecords } from "@/db/schema"
import { MAX_IMPORT_BYTES } from "@/lib/import-data"
import {
  BELIEVE_AND_PUGH,
  CONCEPT_SYNTHESIS,
  MASTER_SPEC,
  FEA_RESULTS,
  VV_CHARTER,
} from "@/lib/tool-id"
import "@/lib/tools"
import { createReviewWorld, type Team } from "@/server/phases/testing"
import { NOW } from "@/server/projects/testing"

import { checkImport } from "./import-screen"
import { exportOf } from "./import-testing"

// A file near the largest that is taken, in each way its rows are matched with those of
// the screen. One search of the rows for each row makes such a file hold up the server
// for everybody, for up to minutes.

vi.setConfig({ testTimeout: 300_000 })

// Many times what a check takes, and a small part of what a search for each row takes.
const MOST_MS = 20_000

const world = createReviewWorld()

const { database, ctx } = world

let team: Team

beforeEach(async () => {
  team = await world.setUp()
  await world.setWorkspace(team.workspace, {
    plan: "capstone_pro",
    planEndsOn: null,
  })
})

afterAll(async () => {
  await database.pool.end()
})

// What the screen holds, written past the save, which is not what is timed.
async function hold(toolId: string, payload: JsonObject) {
  await world.save(team, team.kwaku, toolId, {})
  await database
    .update(toolRecords)
    .set({ payload })
    .where(
      and(eq(toolRecords.projectId, team.id), eq(toolRecords.toolId, toolId))
    )
}

const openPhase = (workbook: "02B" | "02D") =>
  database
    .insert(projectPhases)
    .values({ projectId: team.id, workbook, openedAt: NOW })
    .onConflictDoNothing()

const contentOf = (requestId: string, toolId: string, values: JsonObject) =>
  JSON.stringify({
    schema_version: 1,
    exported_at: NOW.toISOString(),
    project: { id: requestId, title: "Peeler", route: "AC-PD" },
    phase: {
      workbook: getTool(toolId)!.workbook,
      title: "Phase",
      state: "open",
      version: null,
      thesis_only: false,
    },
    tool_id: toolId,
    tool_name: toolId,
    ...exportOf(getTool(toolId)!, values),
    worked_out: {},
    files: [],
    sha256_hash: "0".repeat(64),
  })

// The changes of a check that was near the most a file may hold and in time.
async function checkedInTime(toolId: string, values: JsonObject) {
  const [project] = await database
    .select({ requestId: projects.requestId })
    .from(projects)
    .where(eq(projects.id, team.id))

  const content = contentOf(project!.requestId!, toolId, values)
  const size = Buffer.byteLength(content, "utf8")

  expect(size).toBeGreaterThan(0.7 * MAX_IMPORT_BYTES)
  expect(size).toBeLessThanOrEqual(MAX_IMPORT_BYTES)

  const started = performance.now()

  const answer = await checkImport({
    ctx: ctx(team.kwaku),
    input: { projectId: team.id, toolId, content },
  })

  const took = performance.now() - started

  if (answer.status !== "checked") {
    throw new Error(`Not checked: ${JSON.stringify(answer).slice(0, 500)}`)
  }

  expect(took).toBeLessThan(MOST_MS)
  expect(answer.toCorrect).toEqual([])

  return answer.changes.flatMap(({ field, changes }) =>
    changes.map((change) => ({ field, ...change }))
  )
}

const rows = <Row>(count: number, rowOf: (number: number) => Row) =>
  Array.from({ length: count }, (_, index) => rowOf(index + 1))

const idOf = (prefix: string, number: number) =>
  `${prefix}${String(number).padStart(3, "0")}`

describe("a file near 1 MB is checked in time", () => {
  // The shortest rows that say something, so that a file has the most of them.
  const specifications = (
    count: number,
    unit: string,
    hasIds = true
  ): JsonObject => ({
    specifications: rows(count, (number) => ({
      ...(hasIds && { id: idOf("DS-", number) }),
      unit,
    })),
  })

  it("with rows of kept IDs", async () => {
    const COUNT = 30_000

    const file = specifications(COUNT, "kg")

    expect(await checkedInTime(MASTER_SPEC, file)).toHaveLength(COUNT)

    await hold(MASTER_SPEC, {
      ...specifications(COUNT, "g"),
      lastSpecification: COUNT,
    })

    expect(await checkedInTime(MASTER_SPEC, file)).toHaveLength(COUNT)
  })

  it("with rows that have no ID", async () => {
    const COUNT = 60_000

    const file = specifications(COUNT, "kg", false)

    expect(await checkedInTime(MASTER_SPEC, file)).toHaveLength(COUNT)

    await hold(MASTER_SPEC, {
      ...specifications(COUNT, "g"),
      lastSpecification: COUNT,
    })

    // Each row there is goes, and each of the file is new.
    expect(await checkedInTime(MASTER_SPEC, file)).toHaveLength(2 * COUNT)
  })

  it("with rows of another screen", async () => {
    const COUNT = 30_000

    await openPhase("02D")
    await hold(VV_CHARTER, {
      cases: rows(COUNT, (number) => ({
        id: idOf("SIM-", number),
      })),
      lastCase: COUNT,
    })

    const results = (stress: number): JsonObject => ({
      results: rows(COUNT, (number) => ({
        id: idOf("SIM-", number),
        stress,
      })),
    })

    expect(await checkedInTime(FEA_RESULTS, results(80))).toHaveLength(COUNT)

    await hold(FEA_RESULTS, results(90))

    expect(await checkedInTime(FEA_RESULTS, results(80))).toHaveLength(COUNT)
  })

  it("with a grid that has added rows", async () => {
    await openPhase("02B")
    await hold(CONCEPT_SYNTHESIS, {
      concepts: rows(3, (number) => ({
        id: `C${number}`,
        name: `Concept ${number}`,
      })),
      lastConcept: 3,
    })

    // Most rows are empty, as the shortest row makes the most of them.
    const ROWS = 60_000
    const WRITTEN = 7000

    const pugh = (criterion: string): JsonObject => ({
      pugh: {
        rows: rows(ROWS, String),
        own: Object.fromEntries(
          rows(WRITTEN, (number) => [
            String(number),
            { criterion: `${criterion} ${number}`, weight: 1 },
          ])
        ),
        cells: {},
      },
    })

    const inGrid = async (criterion: string) =>
      (await checkedInTime(BELIEVE_AND_PUGH, pugh(criterion))).filter(
        ({ field }) => field === "pugh"
      )

    expect(await inGrid("Cost")).toHaveLength(WRITTEN)

    await hold(BELIEVE_AND_PUGH, pugh("Mass"))

    expect(await inGrid("Cost")).toHaveLength(WRITTEN)
  })
})
