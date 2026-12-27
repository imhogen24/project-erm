import type { JsonObject } from "@imhogen/engine/db/schema"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import { personProjectRoles } from "@/db/schema"
import { tableOf } from "@/lib/gate"
import {
  CAD_CLASH_DFMA,
  CONSTR_REQS,
  DEFINITIVE_SPEC,
  MATH_GROUPS,
  PRELIM_LAYOUT,
} from "@/lib/tool-id"
import { atKnust } from "@/scripts/db/seed-data"
import { sampleConstrReqs, sampleMathGroups } from "@/scripts/db/seed-layout"
import {
  sampleCadDfma,
  sampleDefinitiveSpec,
  samplePrelimLayout,
} from "@/scripts/db/seed-layout-rest"
import { fillScreens } from "@/scripts/db/seed-screens"
import { screenContent } from "@/server/pdf/screen-pdf"

import { readShownScreen } from "./shown-screen"
import { createReviewWorld, refused, type Team } from "./testing"
import { at } from "./testing-marks"

vi.setConfig({ testTimeout: 40_000 })

const world = createReviewWorld()

const { database, ctx } = world

const PHASE = "02C"

// A team whose third phase is open with all five screens filled from the sheet (so
// G-3.7, G-3.8 and G-3.9 fail and REL-03 is No).
const inSheetLayout = world.once(async () => {
  const made = await world.setUp()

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
          values: sampleDefinitiveSpec,
          drawings: [{ field: "definitiveLayout", picture: "definitive-fits" }],
        },
        { by: writer, toolId: CAD_CLASH_DFMA, values: sampleCadDfma },
      ],
    },
    async () => made.kwaku
  )

  for (const item of ["REL-01", "REL-02", "REL-04"]) {
    await world.tick(made, made.kwaku, item, true, PHASE)
  }

  return made
})

let team: Team

beforeEach(async () => {
  team = await inSheetLayout()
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

async function settleAndApprove(minutes: number) {
  await edit(DEFINITIVE_SPEC, (payload) => ({
    ...payload,
    parts: tableOf(payload, "parts").map((row) =>
      row.name === "1.5 kW Electric Motor" ? { ...row, unitCost: 870 } : row
    ),
  }))
  await edit(CAD_CLASH_DFMA, (payload) => ({
    ...payload,
    cad: tableOf(payload, "cad").map((row) =>
      row.id === "CAD-06" ? { ...row, fitsLocked: "Yes" } : row
    ),
    dfma: tableOf(payload, "dfma").map((row) =>
      row.id === "DFM-05" ? { ...row, actual: 100 } : row
    ),
  }))
  await world.tick(team, team.kwaku, "REL-03", true, PHASE)
  await world.sign(team, team.esi, "DE", { workbook: PHASE })
  await world.sign(team, team.abena, "AN", { workbook: PHASE })
  await world.sign(team, team.kwaku, "CA", { workbook: PHASE })
  await world.submit(team, team.kwaku, at(minutes), PHASE)
  await world.approve(team, team.lecturer, {
    workbook: PHASE,
    now: at(minutes + 1),
  })
}

describe("02C with the sheet's sample", () => {
  it("fails exactly G-3.7, G-3.8 and G-3.9 with zero wrong answers", async () => {
    const { screens, checks, isComplete } = await page()

    expect(screens.every(({ wrong }) => wrong === 0)).toBe(true)
    expect(
      checks.filter(({ problem }) => problem !== undefined).map(({ id }) => id)
    ).toEqual(["G-3.7", "G-3.8", "G-3.9"])
    expect(isComplete).toBe(false)
  })

  it("updates DFM-04 and G-3.6 when ZON-05 mass changes to 15", async () => {
    await edit(PRELIM_LAYOUT, (payload) => ({
      ...payload,
      zones: tableOf(payload, "zones").map((row) =>
        row.id === "ZON-05" ? { ...row, mass: 15 } : row
      ),
    }))

    expect((await shown(PRELIM_LAYOUT)).worked.massLeft).toBe("0.4 kg over")
    expect((await checkOf("G-3.6")).problem).toBe(
      "The zones weigh 65.4 kg, 0.4 kg over the maximum dry mass."
    )

    const dfm04 = tableOf((await shown(CAD_CLASH_DFMA)).worked, "dfma").find(
      ({ id }) => id === "DFM-04"
    )!

    expect(dfm04.actual).toBe("65.4")
    expect(dfm04.result).toBe("Not met")
    expect((await checkOf("G-3.9")).problem).toBe("Not met: DFM-04, DFM-05.")
  })

  it("counts duplicate CAD file names as wrong answers", async () => {
    await edit(DEFINITIVE_SPEC, (payload) => ({
      ...payload,
      parts: tableOf(payload, "parts").map((row) =>
        row.id === "PRT-02"
          ? { ...row, cadFileName: "IGA-CP-FRM-001.iam" }
          : row
      ),
    }))

    expect(await wrongOn(DEFINITIVE_SPEC)).toBe(2)
  })

  it("passes G-3.7 when the supervisor raises the budget cap to 4,800 while open", async () => {
    await world.setLimit(team, "budget_cap", "4800")

    expect(await checkOf("G-3.7")).toMatchObject({
      found: "12 parts, GHS 4,280",
      note: "520 below the cap",
    })
    expect((await checkOf("G-3.7")).problem).toBeUndefined()
  })
})

describe("approval, P4 unlock, and lowering limits afterwards", () => {
  it("locks P3, opens P4, and keeps old limits, totals and results on the approved phase and kept version", async () => {
    await settleAndApprove(4)

    expect(await world.phaseState(team, PHASE)).toBe("approved")
    expect(await world.phaseState(team, "02D")).toBe("open")

    // Lower both limits after approval.
    await world.setLimit(team, "budget_cap", "3500")
    await world.setLimit(team, "max_dry_mass", "55")

    // Approved phase still shows the limits, totals and results of its approval.
    expect((await shown(PRELIM_LAYOUT)).worked).toMatchObject({
      maximumDryMass: "65 kg",
      massLeft: "0.6 kg left",
    })
    expect((await shown(DEFINITIVE_SPEC)).worked).toMatchObject({
      budgetCap: "GHS 4,200",
      budgetLeft: "0 left",
    })
    expect(
      tableOf((await shown(CAD_CLASH_DFMA)).worked, "dfma").find(
        ({ id }) => id === "DFM-04"
      )
    ).toMatchObject({ target: "65", actual: "64.4", result: "Pass" })
    expect((await checkOf("G-3.6")).problem).toBeUndefined()
    expect((await checkOf("G-3.7")).problem).toBeUndefined()
    expect((await checkOf("G-3.9")).problem).toBeUndefined()

    // Reopen for a change: now it follows the lowered limits, while ?version=1 keeps the old ones.
    await world.ask(team, team.kwaku, {
      workbook: PHASE,
      screens: [PRELIM_LAYOUT, DEFINITIVE_SPEC, CAD_CLASH_DFMA],
      now: at(6),
    })
    await world.reopen(team, team.lecturer, at(7))

    expect((await shown(PRELIM_LAYOUT)).worked.massLeft).toBe("9.4 kg over")
    expect((await shown(DEFINITIVE_SPEC)).worked.budgetLeft).toBe("GHS 700 over")
    expect(
      tableOf((await shown(CAD_CLASH_DFMA)).worked, "dfma").find(
        ({ id }) => id === "DFM-04"
      )
    ).toMatchObject({ target: "55", actual: "64.4", result: "Not met" })

    // Kept version 1 still shows the old limits, totals and results.
    expect((await shown(PRELIM_LAYOUT, "1")).worked).toMatchObject({
      maximumDryMass: "65 kg",
      massLeft: "0.6 kg left",
    })
    expect((await shown(DEFINITIVE_SPEC, "1")).worked).toMatchObject({
      budgetCap: "GHS 4,200",
      budgetLeft: "0 left",
    })
    expect(
      tableOf((await shown(CAD_CLASH_DFMA, "1")).worked, "dfma").find(
        ({ id }) => id === "DFM-04"
      )
    ).toMatchObject({ target: "65", actual: "64.4", result: "Pass" })
  })
})

describe("access and pick lists", () => {
  it("supervisor reads all three screens and cannot edit any of them", async () => {
    for (const toolId of [PRELIM_LAYOUT, DEFINITIVE_SPEC, CAD_CLASH_DFMA]) {
      const view = await readShownScreen({
        ctx: ctx(team.lecturer),
        input: { projectId: team.id, toolId },
      })

      expect(view).toBeDefined()

      if (!view || view.version !== undefined) {
        throw new Error(`Expected current screen for ${toolId}`)
      }

      expect(view.screen.can.write).toBe(false)

      expect(
        await refused(
          world.edit(team, team.lecturer, toolId, (payload) => payload)
        )
      ).not.toBe("it was not refused")
    }
  })

  it("prints the worked-out DFMA cells in the PDF of CAD Clash & DFMA", async () => {
    const recordId = (await world.records(team)).find(
      ({ toolId }) => toolId === CAD_CLASH_DFMA
    )!.id

    const { content } = await screenContent({
      ctx: ctx(team.kwaku),
      input: { recordId },
    })

    const dfma = content.sections.find(
      (section) =>
        section.kind === "table" &&
        section.title === "DFMA and specification check"
    )

    expect(dfma).toBeDefined()

    if (!dfma || dfma.kind !== "table") {
      throw new Error("Expected DFMA table in PDF")
    }

    const rowOf = (id: string) => dfma.rows.find((row) => row[0] === id)

    expect(rowOf("DFM-01")?.slice(3, 5)).toEqual(["30", "22"])
    expect(rowOf("DFM-04")?.slice(3, 5)).toEqual(["65", "64.4"])
    expect(rowOf("DFM-05")?.slice(3, 5)).toEqual(["100", "85"])
    expect(rowOf("DFM-05")?.at(-1)).toBe("Not met")
  })

  it("offers drafts from 02C and approved specs from 02A-P1.6", async () => {
    const optionsOf = async (toolId: string, table: string, key: string) => {
      const field = (await shown(toolId)).tool.fields.find(
        (each) => each.key === table
      )

      const column =
        field?.type === "table" &&
        field.columns.find((each) => each.key === key)

      return column && column.type === "select" ? column.options : []
    }

    expect(await optionsOf(PRELIM_LAYOUT, "zones", "groups")).toContain(
      "CG-14: Overall Machine Envelope"
    )
    expect(await optionsOf(DEFINITIVE_SPEC, "parts", "models")).toContain(
      "MM-1: Drum peripheral speed"
    )
    expect(await optionsOf(CAD_CLASH_DFMA, "dfma", "spec")).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/^DS-008: /),
        expect.stringMatching(/^DS-015: /),
      ])
    )
  })
})
