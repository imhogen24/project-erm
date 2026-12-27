import type { JsonObject } from "@imhogen/engine/db/schema"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import { personProjectRoles } from "@/db/schema"
import { tableOf } from "@/lib/gate"
import {
  CAD_CLASH_DFMA,
  CONCEPT_SYNTHESIS,
  CONSTR_REQS,
  DEFINITIVE_SPEC,
  FUNCTION_STRUCTURE,
  MATH_GROUPS,
  PRELIM_LAYOUT,
} from "@/lib/tool-id"
import { typedProblems } from "@/lib/typed-problems"
import { atKnust } from "@/scripts/db/seed-data"
import { sampleConstrReqs, sampleMathGroups } from "@/scripts/db/seed-layout"
import {
  sampleCadDfmaSettled,
  sampleDefinitiveSpecSettled,
  samplePrelimLayout,
} from "@/scripts/db/seed-layout-rest"
import { fillScreens } from "@/scripts/db/seed-screens"
import { screenContent } from "@/server/pdf/screen-pdf"

import { readShownScreen } from "./shown-screen"
import { createReviewWorld, refused, type Team } from "./testing"
import { at } from "./testing-marks"

// Each test takes a project through its first two phases.
vi.setConfig({ testTimeout: 40_000 })

const world = createReviewWorld()

const { database, ctx } = world

const PHASE = "02C"

const DUAL_DRUM = "C1 Modular Dual-Drum Abrasive Peeler + Perforated Grater"

// A team whose third phase is open, with both screens filled in from the sheet.
const inLayout = world.once(async () => {
  const made = await world.setUp()

  // Who signs for the drawings.
  await database
    .insert(personProjectRoles)
    .values({ personId: made.kwaku, projectId: made.id, role: "CA" })
  await world.submitted(made)
  await world.approve(made, made.lecturer, { now: at(1) })
  await world.fillConcepts(made)
  await world.signAll(made, "02B")
  await world.submit(made, made.kwaku, at(2), "02B")
  await world.approve(made, made.lecturer, { workbook: "02B", now: at(3) })

  const writer = {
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
        { by: writer, toolId: CONSTR_REQS, values: sampleConstrReqs },
        { by: writer, toolId: MATH_GROUPS, values: sampleMathGroups },
        {
          by: writer,
          toolId: PRELIM_LAYOUT,
          values: samplePrelimLayout,
          drawings: [{ field: "layoutSketch", picture: "prelim-layout" }],
        },
        {
          by: writer,
          toolId: DEFINITIVE_SPEC,
          values: sampleDefinitiveSpecSettled,
          drawings: [{ field: "definitiveLayout", picture: "definitive-fits" }],
        },
        { by: writer, toolId: CAD_CLASH_DFMA, values: sampleCadDfmaSettled },
      ],
    },
    async () => made.kwaku
  )

  for (const item of ["REL-01", "REL-02", "REL-03", "REL-04"]) {
    await world.tick(made, made.kwaku, item, true, PHASE)
  }

  return made
})

let team: Team

beforeEach(async () => {
  team = await inLayout()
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

const passOf = async (id: string, version?: string) =>
  tableOf((await shown(MATH_GROUPS, version)).worked, "calculations").find(
    (row) => row.id === id
  )!.pass

async function approveLayout(minutes: number) {
  await world.sign(team, team.esi, "DE", { workbook: PHASE })
  await world.sign(team, team.abena, "AN", { workbook: PHASE })
  await world.sign(team, team.kwaku, "CA", { workbook: PHASE })
  await world.submit(team, team.kwaku, at(minutes), PHASE)
  await world.approve(team, team.lecturer, {
    workbook: PHASE,
    now: at(minutes + 1),
  })
}

describe("the phase with the sheet's sample", () => {
  it("has nothing wrong and passes its four checks", async () => {
    const { screens, checks, isComplete } = await page()

    expect(screens.map(({ toolId, wrong }) => [toolId, wrong])).toEqual([
      [CONSTR_REQS, 0],
      [MATH_GROUPS, 0],
      [PRELIM_LAYOUT, 0],
      [DEFINITIVE_SPEC, 0],
      [CAD_CLASH_DFMA, 0],
    ])
    expect(
      checks.map(({ id, found, problem }) => [id, found, problem])
    ).toEqual([
      ["G-3.1", "15 of 15", undefined],
      ["G-3.2", "6 of 6", undefined],
      ["G-3.3", "14 of 14", undefined],
      ["G-3.4", "8 of 8", undefined],
      ["G-3.5", "6 of 6 zones, 820 x 660 x 910 mm", undefined],
      ["G-3.6", "64.4 kg", undefined],
      ["G-3.7", "12 parts, GHS 4,200", undefined],
      ["G-3.8", "6 of 6 clean, 0 clashes", undefined],
      ["G-3.9", "5 of 5", undefined],
    ])
    expect(isComplete).toBe(true)
  })

  it("keeps a failed calculation, but cannot be submitted with it", async () => {
    await edit(MATH_GROUPS, (payload) => ({
      ...payload,
      calculations: tableOf(payload, "calculations").map((row) =>
        row.id === "MM-4" ? { ...row, bendingMoment: 272 } : row
      ),
    }))

    expect(await passOf("MM-4")).toBe("Fail")
    expect((await checkOf("G-3.4")).problem).toBe(
      "Not passed: MM-4 has a safety factor of 1.997, below 2.0."
    )
    expect((await page()).isComplete).toBe(false)
  })

  it("counts a wrong number and a group without a basis", async () => {
    await edit(CONSTR_REQS, (payload) => ({
      ...payload,
      loads: tableOf(payload, "loads").map((row) =>
        row.id === "LD-03" ? { ...row, factor: 0.8 } : row
      ),
    }))
    await edit(MATH_GROUPS, (payload) => ({
      ...payload,
      groups: tableOf(payload, "groups").map((row) =>
        row.id === "CG-06" ? { ...row, otherBasis: "", keyMetric: "" } : row
      ),
    }))

    expect(await wrongOn(CONSTR_REQS)).toBe(1)
    expect(await wrongOn(MATH_GROUPS)).toBe(2)
  })

  it("leaves the other IDs when a calculation is removed, and counts the pick of it", async () => {
    await edit(MATH_GROUPS, (payload) => ({
      ...payload,
      calculations: tableOf(payload, "calculations").filter(
        ({ id }) => id !== "MM-5"
      ),
    }))

    const { values, tool, around } = await shown(MATH_GROUPS)

    expect(tableOf(values, "calculations").map(({ id }) => id)).toEqual([
      "MM-1",
      "MM-2",
      "MM-3",
      "MM-4",
      "MM-6",
      "MM-7",
      "MM-8",
    ])
    expect(typedProblems(MATH_GROUPS, values, tool, around)).toContainEqual({
      field: "groups",
      row: 6,
      column: "models",
      message: "MM-5 is not one of the options",
    })
    // The pick, and one row too few.
    expect(await wrongOn(MATH_GROUPS)).toBe(2)
  })

  it("empties the inputs another equation does not use, and keeps the shared ones", async () => {
    await edit(MATH_GROUPS, (payload) => ({
      ...payload,
      calculations: tableOf(payload, "calculations").map((row) =>
        row.id === "MM-4"
          ? { ...row, equation: "Surface speed, V = π·D·N / 60" }
          : row
      ),
    }))

    const row = tableOf((await shown(MATH_GROUPS)).values, "calculations").find(
      ({ id }) => id === "MM-4"
    )!

    expect(row.diameter).toBe(30)
    expect(row.bendingMoment ?? "").toBe("")
  })
})

describe("the lists", () => {
  it("offer the functions and organs of 02B, and the requirements as they are saved", async () => {
    const optionsOf = async (toolId: string, table: string, key: string) => {
      const field = (await shown(toolId)).tool.fields.find(
        (each) => each.key === table
      )

      const column =
        field?.type === "table" &&
        field.columns.find((each) => each.key === key)

      return column && column.type === "select" ? column.options : []
    }

    const links = await optionsOf(CONSTR_REQS, "requirements", "links")

    for (const id of ["FID-01", "EFID-01", "ORG-01"]) {
      expect(links.some((option) => option.startsWith(`${id}: `))).toBe(true)
    }

    await edit(CONSTR_REQS, (payload) => ({
      ...payload,
      requirements: tableOf(payload, "requirements").map((row) =>
        row.id === "RQN-01"
          ? { ...row, statement: "Carry it all" }
          : row.id === "RQN-02"
            ? { ...row, statement: "" }
            : row
      ),
    }))

    const requirements = await optionsOf(MATH_GROUPS, "groups", "requirements")

    expect(requirements).toContain("RQN-01: Carry it all")
    expect(requirements.some((option) => option.startsWith("RQN-02"))).toBe(
      false
    )
  })
})

describe("who may do what", () => {
  it("nobody types the winning concept, and the supervisor types nothing", async () => {
    expect((await shown(CONSTR_REQS)).worked.winningConcept).toBe(DUAL_DRUM)
    expect(
      await refused(
        edit(CONSTR_REQS, (payload) => ({ ...payload, winningConcept: "C2" }))
      )
    ).not.toBe("it was not refused")

    for (const toolId of [CONSTR_REQS, MATH_GROUPS]) {
      expect(
        await refused(
          world.edit(team, team.lecturer, toolId, (payload) => payload)
        )
      ).not.toBe("it was not refused")
    }
  })
})

describe("the minimum safety factor", () => {
  it("is followed while the phase is open and in review, and kept once it is approved", async () => {
    await world.setLimit(team, "min_safety_factor", "2.5")
    expect(await passOf("MM-2")).toBe("Fail")
    expect((await checkOf("G-3.4")).problem).toBe(
      "Not passed: MM-2 has a safety factor of 2.042, below 2.5."
    )
    await world.setLimit(team, "min_safety_factor", "2")

    await world.sign(team, team.esi, "DE", { workbook: PHASE })
    await world.sign(team, team.abena, "AN", { workbook: PHASE })
    await world.sign(team, team.kwaku, "CA", { workbook: PHASE })
    await world.submit(team, team.kwaku, at(4), PHASE)
    await world.setLimit(team, "min_safety_factor", "3")
    expect(await passOf("MM-2")).toBe("Fail")
    expect((await checkOf("G-3.4")).problem).toContain("below 3.0")

    await world.setLimit(team, "min_safety_factor", "2")
    await world.approve(team, team.lecturer, { workbook: PHASE, now: at(5) })
    await world.setLimit(team, "min_safety_factor", "2.5")

    expect(await world.phaseState(team, PHASE)).toBe("approved")
    expect(await passOf("MM-2")).toBe("Pass")
    expect(await checkOf("G-3.4")).toMatchObject({
      found: "8 of 8",
      needed: "At least 8, all pass. Safety factor at least 2.0",
    })
  })

  it("of an earlier version is that of its approval, and it has no winning concept", async () => {
    await approveLayout(4)
    await world.setLimit(team, "min_safety_factor", "2.5")
    await world.ask(team, team.kwaku, {
      workbook: PHASE,
      screens: [MATH_GROUPS],
      now: at(6),
    })
    await world.reopen(team, team.lecturer, at(7))

    // Open again, it follows the limit of today.
    expect(await passOf("MM-2")).toBe("Fail")
    expect(await passOf("MM-2", "1")).toBe("Pass")

    const then = await shown(CONSTR_REQS, "1")

    expect(then.tool.fields.map(({ key }) => key)).not.toContain(
      "winningConcept"
    )
    expect(then.worked).not.toHaveProperty("winningConcept")
    expect(
      (await shown(CONSTR_REQS)).tool.fields.map(({ key }) => key)
    ).toContain("winningConcept")
  })
})

describe("a change to the second phase", () => {
  async function changeConcepts(
    toolId: string,
    change: (payload: JsonObject) => JsonObject
  ) {
    await world.ask(team, team.kwaku, {
      workbook: "02B",
      screens: [toolId],
      now: at(4),
    })
    await world.reopen(team, team.lecturer, at(5))
    expect((await shown(CONSTR_REQS)).worked.winningConcept).toBe("-")

    await edit(toolId, change)
    await world.signAll(team, "02B")
    await world.submit(team, team.kwaku, at(6), "02B")
    await world.approve(team, team.lecturer, { workbook: "02B", now: at(7) })
  }

  it("to what decides the winner marks this one, which shows it anew", async () => {
    await changeConcepts(CONCEPT_SYNTHESIS, (payload) => ({
      ...payload,
      concepts: tableOf(payload, "concepts").map((row) =>
        row.id === "C1" ? { ...row, name: "Twin Drum Peeler" } : row
      ),
    }))

    expect((await page()).marks.open).toMatchObject([
      { changes: [{ field: "concepts", usedIn: [CONSTR_REQS] }] },
    ])
    expect((await shown(CONSTR_REQS)).worked.winningConcept).toBe(
      "C1 Twin Drum Peeler"
    )
  })

  it("to the functions marks it too", async () => {
    await changeConcepts(FUNCTION_STRUCTURE, (payload) => ({
      ...payload,
      functions: tableOf(payload, "functions").map((row) =>
        row.id === "FID-01" ? { ...row, target: "20 kg" } : row
      ),
    }))

    expect((await page()).marks.open).toHaveLength(1)
  })
})

describe("the PDF", () => {
  it("has a block for each calculation, without the inputs of other equations", async () => {
    const recordId = (await world.records(team)).find(
      ({ toolId }) => toolId === MATH_GROUPS
    )!.id

    const { content } = await screenContent({
      ctx: ctx(team.kwaku),
      input: { recordId },
    })

    const block = content.sections.find(
      ({ title }) => title === "Calculations: MM-4"
    )

    expect(block).toEqual({
      kind: "rows",
      title: "Calculations: MM-4",
      rows: [
        {
          label: "Engineering Purpose",
          value: "Shaft bending stress under drum load",
        },
        {
          label: "Governing Equation",
          value: "Bending stress in a solid shaft, σ = M·c / I",
        },
        { label: "Diameter (mm)", value: "30" },
        { label: "Bending moment (N·m)", value: "85" },
        { label: "Allowable (MPa)", value: "205" },
        { label: "Result", value: "32.067 MPa" },
        { label: "Safety Factor / Ratio", value: "6.392" },
        { label: "Pass?", value: "Pass" },
      ],
    })
  })
})
