import type { JsonObject } from "@imhogen/engine/db/schema"
import { and, eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import { personProjectRoles, toolRecords } from "@/db/schema"
import { tableOf } from "@/lib/gate"
import { ASSY_TREE, EDDMS_QA, FEA_RESULTS, MASTER_BOM } from "@/lib/tool-id"
import { samplePartsPhase } from "@/samples/parts"
import { atKnust } from "@/scripts/db/seed-data"
import { sampleConstrReqs, sampleMathGroups } from "@/scripts/db/seed-layout"
import {
  sampleCadDfmaSettled,
  sampleDefinitiveSpecSettled,
  samplePrelimLayout,
} from "@/scripts/db/seed-layout-rest"
import { sampleMeshParity } from "@/scripts/db/seed-mesh-parity"
import { fillScreens } from "@/scripts/db/seed-screens"
import { sampleCharter, sampleResults } from "@/scripts/db/seed-simulation"
import { screenContent } from "@/server/pdf/screen-pdf"
import {
  CAD_CLASH_DFMA,
  CONSTR_REQS,
  DEFINITIVE_SPEC,
  MATH_GROUPS,
  MESH_PARITY,
  PRELIM_LAYOUT,
  VV_CHARTER,
} from "@/lib/tool-id"

import { answerMark } from "./decide-mark"
import { readVersion } from "./read-version"
import { readShownScreen } from "./shown-screen"
import { createReviewWorld, refused, type Team } from "./testing"
import { at } from "./testing-marks"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

const world = createReviewWorld()

const { database, ctx } = world

const P4 = "02D"

const P5 = "02E"

const by = {
  name: "Kwaku",
  email: "kwaku@university.example",
  details: atKnust("student", "+233 20 000 0000"),
}

// Three phases stood in for as approved would make no marks, so all of them are really
// handed in. The fifth is open with every screen filled in.
const readyInP5 = world.once(async () => {
  const made = await world.setUp()

  const signed = async (workbook: "02C" | "02D", now: Date) => {
    await world.tickAll(made, made.kwaku, workbook)

    if (workbook === P4) {
      await world.sign(made, made.kwaku, "PL", { workbook })
    } else {
      await world.sign(made, made.abena, "CA", { workbook })
    }

    await world.sign(made, made.esi, "DE", { workbook })
    await world.sign(made, made.abena, "AN", { workbook })
    await world.submit(made, made.kwaku, now, workbook)
    await world.approve(made, made.lecturer, { workbook, now })
  }

  const fill = (records: Parameters<typeof fillScreens>[1]["records"]) =>
    fillScreens(
      database,
      { projectId: made.id, requestId: made.id, records },
      async () => made.kwaku
    )

  await database
    .insert(personProjectRoles)
    .values({ projectId: made.id, personId: made.abena, role: "CA" })
  await world.submitted(made)
  await world.approve(made, made.lecturer, { now: at(1) })
  await world.fillConcepts(made)
  await world.signAll(made, "02B")
  await world.submit(made, made.kwaku, at(2), "02B")
  await world.approve(made, made.lecturer, { workbook: "02B", now: at(3) })
  await fill([
    { by, toolId: CONSTR_REQS, values: sampleConstrReqs },
    { by, toolId: MATH_GROUPS, values: sampleMathGroups },
    {
      by,
      toolId: PRELIM_LAYOUT,
      values: samplePrelimLayout,
      drawings: [{ field: "layoutSketch", picture: "prelim-layout" }],
    },
    {
      by,
      toolId: DEFINITIVE_SPEC,
      values: sampleDefinitiveSpecSettled,
      drawings: [{ field: "definitiveLayout", picture: "definitive-fits" }],
    },
    { by, toolId: CAD_CLASH_DFMA, values: sampleCadDfmaSettled },
  ])
  await signed("02C", at(4))
  await fill([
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
      values: {
        ...sampleResults,
        hotspots: tableOf(sampleResults, "hotspots").map((row) => ({
          ...row,
          status: "Closed — Pass",
        })),
      },
      drawings: [{ field: "contourPlots", picture: "fea-contours" }],
    },
  ])
  await signed(P4, at(6))

  for (const [toolId, values] of samplePartsPhase()) {
    await world.save(made, made.kwaku, toolId, values)
  }

  return made
})

let team: Team

beforeEach(async () => {
  team = await readyInP5()
})

afterAll(async () => {
  await database.pool.end()
})

const edit = (toolId: string, change: (payload: JsonObject) => JsonObject) =>
  world.edit(team, team.kwaku, toolId, change)

const inRow =
  (table: string, id: string, cells: JsonObject, key = "id") =>
  (payload: JsonObject): JsonObject => ({
    ...payload,
    [table]: tableOf(payload, table).map((row) =>
      row[key] === id ? { ...row, ...cells } : row
    ),
  })

const handInParts = async (now = at(8)) => {
  await world.tickAll(team, team.kwaku, P5)
  await world.sign(team, team.kwaku, "PL", { workbook: P5 })
  await world.sign(team, team.esi, "DE", { workbook: P5 })
  await world.sign(team, team.abena, "CA", { workbook: P5 })
  await world.submit(team, team.kwaku, now, P5)
}

const checkOf = async (id: string) =>
  (await world.view(team, team.kwaku, P5)).checks.find(
    (check) => check.id === id
  )!

const shown = async (toolId: string, version?: string) =>
  (await readShownScreen({
    ctx: ctx(team.kwaku),
    input: { projectId: team.id, toolId, version },
  }))!

// Opens the fourth phase for a change and renames the change of the third hotspot.
async function changeHotspot(day: number) {
  await world.ask(team, team.kwaku, {
    workbook: P4,
    now: at(day),
    reason: "The hood became thicker still",
    screens: [FEA_RESULTS],
  })
  await world.reopen(team, team.lecturer, at(day))
  await edit(
    FEA_RESULTS,
    inRow("hotspots", "OPT-03", { change: "Hood is now 3.0 mm" })
  )
  await world.tickAll(team, team.kwaku, P4)
  await world.sign(team, team.kwaku, "PL", { workbook: P4 })
  await world.sign(team, team.esi, "DE", { workbook: P4 })
  await world.sign(team, team.abena, "AN", { workbook: P4 })
  await world.submit(team, team.kwaku, at(day + 1), P4)
  await world.approve(team, team.lecturer, { workbook: P4, now: at(day + 1) })
}

const changeOf = (worked: JsonObject) =>
  tableOf(worked, "changes")[2]!.modification

describe("the fifth phase", () => {
  it("keeps the numbers and hotspots it was approved with, and is marked when a hotspot changes", async () => {
    await handInParts()
    await world.approve(team, team.lecturer, { workbook: P5, now: at(9) })
    await world.setLimit(team, "budget_cap", "4000")
    await world.setLimit(team, "max_dry_mass", "50")
    await changeHotspot(10)

    const { checks, marks, state } = await world.view(team, team.kwaku, P5)

    expect(state).toBe("approved")
    expect(
      checks.map(({ id, found, problem }) => [id, found, problem])
    ).toEqual([
      ["G-5.1", "18 parts, 11 made, 7 bought", undefined],
      ["G-5.2", "GHS 4,125", undefined],
      ["G-5.3", "57.6 kg", undefined],
      ["G-5.4", "3 of 3", undefined],
      ["G-5.5", "15 of 15 nodes, 18 of 18 parts", undefined],
      ["G-5.6", "8 of 8", undefined],
      ["G-5.7", "6 of 6, 0 open", undefined],
    ])

    const { worked } = await shown(MASTER_BOM)

    expect(worked).toMatchObject({
      budgetCap: "GHS 4,200",
      budgetLeft: "GHS 75 left",
      maxDryMass: "65 kg",
      massLeft: "7.4 kg left",
    })
    expect(changeOf(worked)).toMatch(/^Thickened SS304 hood 1\.5 -> 2\.0 mm/)

    expect(marks.open).toHaveLength(1)
    expect(marks.open[0]!.changes).toContainEqual(
      expect.objectContaining({
        field: "hotspots",
        screen: expect.objectContaining({ toolId: FEA_RESULTS }),
        usedIn: expect.arrayContaining([MASTER_BOM]),
      })
    )

    // A second version, with other limits and the new words of the hotspot.
    await world.setLimit(team, "budget_cap", "5000")
    await world.setLimit(team, "max_dry_mass", "80")
    await world.ask(team, team.kwaku, {
      workbook: P5,
      now: at(12),
      reason: "The hood changed",
      screens: [MASTER_BOM],
    })
    await world.reopen(team, team.lecturer, at(12))
    await answerMark({
      ctx: ctx(team.kwaku),
      input: {
        projectId: team.id,
        markId: marks.open[0]!.id,
        reason: "The part is the same.",
      },
      now: at(13),
    })
    await handInParts(at(14))
    await world.approve(team, team.lecturer, { workbook: P5, now: at(14) })

    const second = await shown(MASTER_BOM)

    expect(second.worked.budgetLeft).toBe("GHS 875 left")
    expect(changeOf(second.worked)).toBe("Hood is now 3.0 mm")

    const kept = await shown(MASTER_BOM, "1")

    expect(kept.worked).toMatchObject({
      budgetLeft: "GHS 75 left",
      massLeft: "7.4 kg left",
    })
    expect(changeOf(kept.worked)).toMatch(/^Thickened/)

    const first = await readVersion({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id, workbook: P5, version: "1" },
    })

    expect(first.checks.find(({ id }) => id === "G-5.2")).toMatchObject({
      found: "GHS 4,125",
      note: "75 below the cap",
    })
  })

  it("follows the hotspots and the limits while it is open", async () => {
    await changeHotspot(8)
    expect(changeOf((await shown(MASTER_BOM)).worked)).toBe(
      "Hood is now 3.0 mm"
    )

    await world.setLimit(team, "budget_cap", "4000")
    expect((await checkOf("G-5.2")).problem).toBe(
      "The parts cost GHS 4,125, GHS 125 over the budget cap."
    )
  })

  it("counts the hotspots for somebody who only reads, before anything is saved", async () => {
    const { id } = (await world.records(team)).find(
      ({ toolId }) => toolId === MASTER_BOM
    )!

    // As if it was never saved: a voided record is read nowhere.
    await database
      .update(toolRecords)
      .set({ state: "void" })
      .where(eq(toolRecords.id, id))

    const { worked } = (await readShownScreen({
      ctx: ctx(team.lecturer),
      input: { projectId: team.id, toolId: MASTER_BOM },
    }))!

    expect(worked.changesInPartsList).toBe("0 of 3")
  })

  it("keeps a check of a renamed drawing, and refuses a removed one or an open redline", async () => {
    await edit(
      EDDMS_QA,
      inRow("drawings", "DWG-07", { title: "Guard, second issue" })
    )
    expect((await checkOf("G-5.7")).problem).toBeUndefined()

    await edit(
      EDDMS_QA,
      inRow("redlines", "QA-05", { result: "Fail", status: "Pending Fix" })
    )
    expect((await checkOf("G-5.7")).problem).toBe("Not closed: QA-05.")
    expect(await refused(handInParts())).not.toBe("it was not refused")
    expect(await world.phaseState(team, P5)).toBe("open")

    await edit(EDDMS_QA, (payload) => ({
      ...payload,
      drawings: tableOf(payload, "drawings").filter(
        ({ id }) => id !== "DWG-07"
      ),
    }))
    expect((await checkOf("G-5.6")).problem).toBe("7 of 8 drawings.")

    const { screens } = await world.view(team, team.kwaku, P5)

    // One row too few, and the pick in each of three checks.
    expect(screens.find(({ toolId }) => toolId === EDDMS_QA)!.wrong).toBe(4)
  })

  it("is refused while the general assembly is not drawn, and opens the sixth once approved", async () => {
    const [canvas] = await database
      .select({ payload: toolRecords.payload })
      .from(toolRecords)
      .where(
        and(
          eq(toolRecords.projectId, team.id),
          eq(toolRecords.toolId, EDDMS_QA)
        )
      )

    await edit(EDDMS_QA, (payload) => ({ ...payload, generalAssembly: null }))
    expect(await refused(handInParts())).not.toBe("it was not refused")
    expect(await world.phaseState(team, P5)).toBe("open")

    await edit(EDDMS_QA, (payload) => ({
      ...payload,
      generalAssembly: canvas!.payload.generalAssembly!,
    }))
    await handInParts()
    await world.approve(team, team.lecturer, { workbook: P5, now: at(9) })
    expect(await world.phaseState(team, P5)).toBe("approved")
    expect(await world.phaseState(team, "02F")).toBe("open")
  })

  it("saves a total over its limit, and refuses to submit it", async () => {
    await edit(MASTER_BOM, inRow("parts", "BOM-09", { unitCost: 840 }))
    expect((await checkOf("G-5.2")).problem).toBe(
      "The parts cost GHS 4,205, GHS 5 over the budget cap."
    )
    expect(await refused(handInParts())).not.toBe("it was not refused")
    expect(await world.phaseState(team, P5)).toBe("open")
  })

  it("keeps the picks of a renamed part, and refuses those of a removed one", async () => {
    await edit(MASTER_BOM, inRow("parts", "BOM-12", { name: "Welded guard" }))

    const wrong = async () =>
      Object.fromEntries(
        (await world.view(team, team.kwaku, P5)).screens.map(
          ({ toolId, wrong: count }) => [toolId, count]
        )
      )

    expect(await wrong()).toEqual({
      [MASTER_BOM]: 0,
      [ASSY_TREE]: 0,
      [EDDMS_QA]: 0,
    })
    expect((await checkOf("G-5.5")).problem).toBeUndefined()

    await edit(MASTER_BOM, (payload) => ({
      ...payload,
      parts: tableOf(payload, "parts").filter(({ id }) => id !== "BOM-12"),
    }))

    const [bom] = await database
      .select({ payload: toolRecords.payload })
      .from(toolRecords)
      .where(
        and(
          eq(toolRecords.projectId, team.id),
          eq(toolRecords.toolId, MASTER_BOM)
        )
      )

    expect(
      tableOf(bom!.payload, "changes").map(({ partsChanged }) => partsChanged)
    ).toContain("BOM-12")

    // The removed part is wrong where it was picked; one row too few is wrong as well.
    expect(await wrong()).toEqual({
      [MASTER_BOM]: 2,
      [ASSY_TREE]: 1,
      [EDDMS_QA]: 0,
    })
    expect((await checkOf("G-5.4")).problem).toBe(
      "Not in the parts list yet: OPT-03."
    )
    expect((await checkOf("G-5.5")).problem).toBe("Not complete: ND-13.")
  })

  it("prints the outline of the tree line by line", async () => {
    const { id } = (await world.records(team)).find(
      ({ toolId }) => toolId === ASSY_TREE
    )!

    const { content } = await screenContent({
      ctx: ctx(team.kwaku),
      input: { recordId: id },
    })

    expect(JSON.stringify(content.sections)).toContain(
      "(Top Assembly)\\n– L1 SUB-FRM-100 Base Frame, Top Deck & Leveling Feet Sub-Assembly\\n– – L2 IGA-CP-FRM-001/002"
    )
  })
})
