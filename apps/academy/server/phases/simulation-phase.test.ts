import type { JsonObject } from "@imhogen/engine/db/schema"
import { and, eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import { projectPhases } from "@/db/schema"
import { tableOf } from "@/lib/gate"
import {
  CONSTR_REQS,
  DEFINITIVE_SPEC,
  FEA_RESULTS,
  MATH_GROUPS,
  MESH_PARITY,
  VV_CHARTER,
} from "@/lib/tool-id"
import { atKnust } from "@/scripts/db/seed-data"
import { sampleConstrReqs, sampleMathGroups } from "@/scripts/db/seed-layout"
import { sampleDefinitiveSpec } from "@/scripts/db/seed-layout-rest"
import { sampleMeshParity } from "@/scripts/db/seed-mesh-parity"
import { fillScreens } from "@/scripts/db/seed-screens"
import { sampleCharter, sampleResults } from "@/scripts/db/seed-simulation"
import { screenContent } from "@/server/pdf/screen-pdf"

import { readShownScreen } from "./shown-screen"
import { createReviewWorld, refused, type Team } from "./testing"
import { at } from "./testing-marks"

vi.setConfig({ testTimeout: 40_000 })

const world = createReviewWorld()

const { database, ctx } = world

const PHASE = "02D"

const CLOSED = "Closed — Pass"

const putPhase = (
  projectId: string,
  workbook: "02A" | "02B" | "02C" | "02D",
  state: "open" | "approved"
) => {
  const values = {
    state,
    openedAt: at(0),
    approvedAt: state === "approved" ? at(0) : null,
  }

  return database
    .insert(projectPhases)
    .values({ projectId, workbook, ...values })
    .onConflictDoUpdate({
      target: [projectPhases.projectId, projectPhases.workbook],
      set: values,
    })
}

// A team in its fourth phase, filled in from the sheet. The phases before it count as
// approved, with the loads and the parts it picks.
const inSimulation = world.once(async () => {
  const made = await world.setUp()

  await putPhase(made.id, "02A", "approved")
  await putPhase(made.id, "02B", "approved")
  await putPhase(made.id, "02C", "open")
  await world.save(made, made.kwaku, CONSTR_REQS, sampleConstrReqs)
  await world.save(made, made.kwaku, MATH_GROUPS, sampleMathGroups)
  await world.save(made, made.kwaku, DEFINITIVE_SPEC, sampleDefinitiveSpec)
  await putPhase(made.id, "02C", "approved")
  await putPhase(made.id, PHASE, "open")

  const by = {
    name: "Kwaku",
    email: "kwaku@university.example",
    details: atKnust("student", "+233 20 000 0000"),
  }

  await fillScreens(
    database,
    {
      projectId: made.id,
      requestId: made.id,
      records: [
        { by, toolId: VV_CHARTER, values: sampleCharter },
        {
          by,
          toolId: MESH_PARITY,
          values: sampleMeshParity,
          drawings: [{ field: "meshCanvas", picture: "mesh-density" }],
        },
        {
          by,
          toolId: FEA_RESULTS,
          values: sampleResults,
          drawings: [{ field: "contourPlots", picture: "fea-contours" }],
        },
      ],
    },
    async () => made.kwaku
  )

  return made
})

let team: Team

beforeEach(async () => {
  team = await inSimulation()
})

afterAll(async () => {
  await database.pool.end()
})

const shown = async (toolId: string, version?: string) =>
  (await readShownScreen({
    ctx: ctx(team.kwaku),
    input: { projectId: team.id, toolId, version },
  }))!

const page = () => world.view(team, team.kwaku, PHASE)

const checkOf = async (id: string) =>
  (await page()).checks.find((check) => check.id === id)!

const wrongOn = async (toolId: string) =>
  (await page()).screens.find((screen) => screen.toolId === toolId)!.wrong

const edit = (toolId: string, change: (payload: JsonObject) => JsonObject) =>
  world.edit(team, team.kwaku, toolId, change)

const setRow = (
  toolId: string,
  table: string,
  id: string,
  cells: Record<string, string | number>
) =>
  edit(toolId, (payload) => ({
    ...payload,
    [table]: tableOf(payload, table).map((row) =>
      row.id === id ? { ...row, ...cells } : row
    ),
  }))

const removeRow = (toolId: string, table: string, id: string) =>
  edit(toolId, (payload) => ({
    ...payload,
    [table]: tableOf(payload, table).filter((row) => row.id !== id),
  }))

const rowOf = async (toolId: string, table: string, id: string) =>
  tableOf((await shown(toolId)).worked, table).find((row) => row.id === id)

const optionsOf = async (toolId: string, table: string, key: string) => {
  const field = (await shown(toolId)).tool.fields.find(
    (each) => each.key === table
  )

  const column =
    field?.type === "table" && field.columns.find((each) => each.key === key)

  return column && column.type === "select" ? column.options : []
}

describe("the fourth phase with the sheet's sample", () => {
  it("has no wrong answer, and only OPT-03 is open", async () => {
    const { screens, checks } = await page()

    expect(screens.map(({ toolId, wrong }) => [toolId, wrong])).toEqual([
      [VV_CHARTER, 0],
      [MESH_PARITY, 0],
      [FEA_RESULTS, 0],
    ])
    expect(
      checks.flatMap(({ id, problem }) => (problem ? [[id, problem]] : []))
    ).toEqual([["G-4.6", "Not closed: OPT-03."]])
  })

  it("lists the parts and loads of the third phase, and its own cases", async () => {
    expect(await optionsOf(VV_CHARTER, "materials", "parts")).toContain(
      "PRT-03: Main Drum Shaft (Ø30)"
    )
    expect(await optionsOf(VV_CHARTER, "cases", "loads")).toContain(
      "LD-04: Manual Hopper Lid & Guard Latch Force"
    )
    expect(await optionsOf(FEA_RESULTS, "hotspots", "loadCase")).toContain(
      "SIM-05: Drum Guard & Discharge Hood"
    )
  })

  it("keeps every pick of a renamed material and load case, with the new name", async () => {
    await setRow(VV_CHARTER, "materials", "VVM-03", { name: "AISI 430 SS" })
    await setRow(VV_CHARTER, "cases", "SIM-05", { part: "Welded guard" })

    expect(await wrongOn(VV_CHARTER)).toBe(0)
    expect(await wrongOn(FEA_RESULTS)).toBe(0)
    expect(await rowOf(VV_CHARTER, "cases", "SIM-05")).toMatchObject({
      material: "VVM-03",
    })
    expect(await rowOf(FEA_RESULTS, "hotspots", "OPT-03")).toMatchObject({
      loadCase: "SIM-05",
    })
    expect(await optionsOf(FEA_RESULTS, "hotspots", "loadCase")).toContain(
      "SIM-05: Welded guard"
    )

    const recordId = (await world.records(team)).find(
      ({ toolId }) => toolId === VV_CHARTER
    )!.id

    const { content } = await screenContent({
      ctx: ctx(team.kwaku),
      input: { recordId },
    })

    expect(JSON.stringify(content.sections)).toContain("VVM-03: AISI 430 SS")
  })

  it("makes the picks of a removed material and a removed load wrong answers", async () => {
    await removeRow(VV_CHARTER, "materials", "VVM-03")
    // SIM-03 and SIM-05, and the table with five rows.
    expect(await wrongOn(VV_CHARTER)).toBe(3)

    await setRow(VV_CHARTER, "cases", "SIM-01", { loads: "LD-99" })
    expect(await wrongOn(VV_CHARTER)).toBe(4)
  })

  it("gives a new load case an empty row, and takes a removed one with its results", async () => {
    await edit(VV_CHARTER, (payload) => ({
      ...payload,
      cases: [
        ...tableOf(payload, "cases"),
        { ...tableOf(payload, "cases")[0], id: "new:1", part: "Drum lid" },
      ],
    }))

    const ids = async () =>
      tableOf((await shown(FEA_RESULTS)).values, "results").map(({ id }) => id)

    expect(await ids()).toHaveLength(7)
    expect(await rowOf(FEA_RESULTS, "results", "SIM-07")).toMatchObject({
      part: "Drum lid",
      yield: "290",
      factor: "-",
      result: "-",
    })
    expect((await checkOf("G-4.5")).problem).toBe("Not complete: SIM-07.")

    const before = await rowOf(FEA_RESULTS, "results", "SIM-05")

    await removeRow(VV_CHARTER, "cases", "SIM-07")
    expect(await ids()).toHaveLength(6)
    expect(await rowOf(FEA_RESULTS, "results", "SIM-05")).toEqual(before)
    expect((await checkOf("G-4.5")).problem).toBeUndefined()
  })

  it("counts Closed — Pass on a failing case, and a first mode that is missing", async () => {
    await setRow(FEA_RESULTS, "results", "SIM-05", { mode: 24.2 })
    expect(await wrongOn(FEA_RESULTS)).toBe(0)

    await setRow(FEA_RESULTS, "hotspots", "OPT-03", { status: CLOSED })
    expect(await wrongOn(FEA_RESULTS)).toBe(1)

    await edit(FEA_RESULTS, (payload) => ({
      ...payload,
      results: tableOf(payload, "results").map(({ mode, ...row }) =>
        row.id === "SIM-02" || mode === undefined ? row : { ...row, mode }
      ),
    }))
    expect(await wrongOn(FEA_RESULTS)).toBe(2)
  })
})

describe("who may do what", () => {
  it("lets the supervisor read and not type, and nobody else in", async () => {
    for (const toolId of [VV_CHARTER, FEA_RESULTS]) {
      const view = await readShownScreen({
        ctx: ctx(team.lecturer),
        input: { projectId: team.id, toolId },
      })

      expect(view?.version === undefined && view?.screen.can.write).toBe(false)
      expect(
        await refused(
          world.edit(team, team.lecturer, toolId, (payload) => payload)
        )
      ).not.toBe("it was not refused")

      // IMHOGEN staff, and a student of no team.
      for (const other of [team.ama, team.yaw]) {
        expect(
          await refused(
            readShownScreen({
              ctx: ctx(other),
              input: { projectId: team.id, toolId },
            })
          )
        ).not.toBe("it was not refused")
      }
    }
  })
})

describe("the limits", () => {
  it("count at once while the phase is open", async () => {
    await world.setLimit(team, "min_first_mode", "50")
    expect((await checkOf("G-4.5")).problem).toBe(
      "SIM-05 has a first mode of 46.5 Hz, below 50 Hz."
    )
    expect(await rowOf(FEA_RESULTS, "results", "SIM-05")).toMatchObject({
      result: "Fail",
    })

    await world.setLimit(team, "min_first_mode", "30")
    expect((await checkOf("G-4.5")).problem).toBeUndefined()
  })

  it("stay those of the approval once the phase is approved, also in its version", async () => {
    await setRow(FEA_RESULTS, "hotspots", "OPT-03", { status: CLOSED })
    await world.tickAll(team, team.kwaku, PHASE)

    for (const { key } of (await page()).signOffs) {
      if (key === "PL" || key === "DE" || key === "AN") {
        const actor = { PL: team.kwaku, DE: team.esi, AN: team.abena }[key]

        await world.sign(team, actor, key, { workbook: PHASE })
      }
    }

    await world.submit(team, team.kwaku, at(4), PHASE)
    await world.approve(team, team.lecturer, { workbook: PHASE, now: at(5) })
    expect(await world.phaseState(team, PHASE)).toBe("approved")

    await world.setLimit(team, "min_safety_factor", "3")
    await world.setLimit(team, "min_first_mode", "50")

    const { checks, screens } = await page()

    expect(checks.every(({ problem }) => problem === undefined)).toBe(true)
    expect(checks.find(({ id }) => id === "G-4.5")!.needed).toContain(
      "Safety factor at least 2.0, first mode at least 30 Hz"
    )
    expect(screens.every(({ wrong }) => wrong === 0)).toBe(true)
    expect(await rowOf(FEA_RESULTS, "results", "SIM-05")).toMatchObject({
      result: "Pass",
    })

    // Open for a change, it follows the new ones, and version 1 keeps its own.
    await world.ask(team, team.kwaku, {
      workbook: PHASE,
      screens: [VV_CHARTER, FEA_RESULTS],
      now: at(6),
    })
    await world.reopen(team, team.lecturer, at(7))
    expect(await rowOf(FEA_RESULTS, "results", "SIM-05")).toMatchObject({
      result: "Fail",
    })
    expect(
      tableOf((await shown(FEA_RESULTS, "1")).worked, "results").map(
        ({ result }) => result
      )
    ).toEqual(Array.from({ length: 6 }, () => "Pass"))

    const [kept] = await database
      .select({ state: projectPhases.state })
      .from(projectPhases)
      .where(
        and(
          eq(projectPhases.projectId, team.id),
          eq(projectPhases.workbook, PHASE)
        )
      )

    expect(kept?.state).toBe("open")
  })
})
