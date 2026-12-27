import { and, eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it } from "vitest"
import { z } from "zod"

import { toolRecords } from "@/db/schema"
import {
  DESIGN_BASIS,
  ENERGY_BALANCE,
  MASS_BALANCE,
  MEB_SUMMARY,
} from "@/lib/tool-id"
import { flourLine } from "@/scripts/db/samples/rdp-414"
import { fillScreens } from "@/scripts/db/seed-screens"
import { screenDataOf } from "@/server/data/screen-data"
import { screenContent } from "@/server/pdf/screen-pdf"
import { NOW } from "@/server/projects/testing"

import { approvedLine } from "./approved-line"
import { readShownScreen } from "./shown-screen"
import { createReviewWorld, refused, withCell, type Team } from "./testing"

const world = createReviewWorld()

const { database, ctx } = world

const workbook = "03C"

// Each step of a phase has a time of its own: what the last approval was based on is
// found by when it was submitted.
const at = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000)

const rowsOf = z.array(z.record(z.string(), z.json()))

let team: Team

const filled = world.once(async (): Promise<Team> => {
  const who = await world.setUpPeople()

  await world.setWorkspace(who.workspace, { plan: "capstone_pro" })

  const id = await world.start(who.kwaku, who.workspace, {
    output: "new_line",
  })

  await world.join(id, who.kwaku, who.esi, ["DE"])
  await world.join(id, who.kwaku, who.abena, ["AN"])
  await world.makeReady(id, who.kwaku, who.lecturer)
  await fillScreens(
    database,
    {
      projectId: id,
      requestId: id,
      records: flourLine.screens![0]!.records,
    },
    async () => who.kwaku
  )

  return { ...who, id }
})

beforeEach(async () => {
  team = await filled()
})

afterAll(async () => {
  await database.pool.end()
})

const recordIdOf = async (toolId: string) => {
  const [record] = await database
    .select({ id: toolRecords.id })
    .from(toolRecords)
    .where(
      and(eq(toolRecords.projectId, team.id), eq(toolRecords.toolId, toolId))
    )

  return record!.id
}

async function approveP3(minutes = 0) {
  for (const item of ["REL-01", "REL-02", "REL-03", "REL-04"]) {
    await world.tick(team, team.kwaku, item, true, workbook)
  }

  await world.signAll(team, workbook)
  await world.submit(team, team.kwaku, at(minutes), workbook)
  await world.approve(team, team.lecturer, {
    workbook,
    now: at(minutes + 1),
  })
}

describe("approvedLine for later phases", () => {
  it("returns undefined before approval, returns the full line with peak case after approval, and ignores later limit changes", async () => {
    expect(await approvedLine(database, team.id)).toBeUndefined()

    await approveP3()

    const line = await approvedLine(database, team.id)

    expect(line).toBeDefined()
    expect(line!.designBasis).toMatchObject({
      rawFeedRate: 1000,
      rawFeedMoisture: 68,
      targetProductMoisture: 12,
      ambientTemperature: 28,
      operatingHoursPerDay: 8,
      heatLossFactor: 10,
      drySolidsIn: 320,
    })
    expect(line!.units).toHaveLength(5)
    expect(line!.units[4]).toMatchObject({
      id: "UOP-05",
      name: "500-DRY: Pneumatic Flash Dryer",
      temperature: 140,
      pressure: 1.01,
      sourcing: "Custom (AC-PD)",
      isCustom: true,
    })
    expect(line!.streams).toHaveLength(11)
    expect(line!.energy.plant).toMatchObject({
      electricalIn: 36.5,
      thermalIn: 152,
      totalIn: 188.5,
      usefulDuty: 164.2,
      loss: 24.3,
      isClosed: true,
    })
    expect(line!.seasonal.peak).toMatchObject({
      caseId: "SEN-02",
      rawFeed: 1150,
      feedMoisture: 72,
      evapLoad: 244.732,
      thermalDuty: 185.44,
      elecLoad: 41.975,
      productOut: 298.354,
    })
    expect(line!.seasonal.cases).toHaveLength(3)

    // Changing limits afterwards does not change the approved line.
    await world.setLimit(team, "seasonal_margin", "25")
    await world.setLimit(team, "balance_closure_limit", "3")

    const afterLimitChange = await approvedLine(database, team.id)

    expect(afterLimitChange!.seasonal.peak.rawFeed).toBe(1150)
    expect(afterLimitChange!.limits).toEqual({
      balanceClosureLimit: 0.5,
      seasonalMargin: 15,
    })
  })

  it("returns undefined while 03C is open for a change", async () => {
    await approveP3()
    await world.ask(team, team.kwaku, {
      workbook,
      now: at(2),
      reason: "Revise dryer",
      screens: [ENERGY_BALANCE],
    })
    await world.reopen(team, team.lecturer, at(3))

    expect(await approvedLine(database, team.id)).toBeUndefined()
  })
})

describe("P3.3 and P3.4 versions, PDF, Export data and permissions", () => {
  it("keeps version 1 energy rows, seasonal cases, summary and chart after changing a unit, a stream and both limits and approving again", async () => {
    const p33Id = await recordIdOf(ENERGY_BALANCE)
    const p34Id = await recordIdOf(MEB_SUMMARY)

    // Export data of P3.3 and P3.4 holds worked-out values.
    const { data: p33Data } = await screenDataOf({
      ctx: ctx(team.kwaku),
      input: { recordId: p33Id },
      now: NOW,
    })

    expect(p33Data.worked_out).toMatchObject({
      electricityIn: "36.5 kW",
      heatIn: "152 kW",
      leastEvapHeat: "125.8 kW",
    })
    expect(rowsOf.parse(p33Data.worked_out.seasonalCases)).toHaveLength(3)

    const { data: p34Data } = await screenDataOf({
      ctx: ctx(team.kwaku),
      input: { recordId: p34Id },
      now: NOW,
    })

    expect(rowsOf.parse(p34Data.worked_out.mebSummary)).toHaveLength(6)
    expect(rowsOf.parse(p34Data.worked_out.unitParity)).toHaveLength(5)

    // PDF of P3.4 includes the mass balance bar chart with 5 units.
    const { content: p34Pdf } = await screenContent({
      ctx: ctx(team.kwaku),
      input: { recordId: p34Id },
      now: NOW,
    })

    const chartSection = p34Pdf.sections.find(
      (section) => section.kind === "diagram"
    )

    expect(chartSection?.kind).toBe("diagram")

    if (
      chartSection?.kind === "diagram" &&
      chartSection.drawing.kind === "chart"
    ) {
      expect(chartSection.drawing.points).toHaveLength(5)
      expect(chartSection.drawing.points[1]?.name).toBe(
        "200-PEL: Abrasive Drum Peeler"
      )
      expect(chartSection.drawing.points[4]?.values[1]?.value).toBe(496)
    }

    // Approve version 1.
    await approveP3()

    // Reopen for a change, modify a unit (UOP-02), a stream (S-07 water 36), and both limits, then approve version 2.
    await world.ask(team, team.kwaku, {
      workbook,
      now: at(2),
      reason: "Revise peeler, product water and limits",
      screens: [DESIGN_BASIS, MASS_BALANCE, ENERGY_BALANCE],
    })
    await world.reopen(team, team.lecturer, at(3))
    await world.setLimit(team, "balance_closure_limit", "2")
    await world.setLimit(team, "seasonal_margin", "20")

    await world.edit(team, team.esi, DESIGN_BASIS, (payload) =>
      withCell(payload, "unitOperations", 1, {
        name: "200-PEL: Rotary Brush Peeler",
      })
    )
    // S-07 water 35.4 -> 35.0 (still <=12% moisture and within 2% closure limit).
    await world.edit(team, team.esi, MASS_BALANCE, (payload) =>
      withCell(payload, "streams", 6, { water: 35 })
    )
    // Raise peak electrical factor from 1.15 to 1.2 so CHK-07 passes at 20% margin.
    await world.edit(team, team.abena, ENERGY_BALANCE, (payload) =>
      withCell(payload, "seasonalFactors", 0, { electricalFactor: 1.2 })
    )

    await approveP3(4)

    // Current (version 2) shows new name, new peak feed 1,200, new product 295.
    const v2P33 = await readShownScreen({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id, toolId: ENERGY_BALANCE },
    })

    expect(rowsOf.parse(v2P33!.worked.energyBalances)[1]?.unitOperation).toBe(
      "200-PEL: Rotary Brush Peeler"
    )
    expect(rowsOf.parse(v2P33!.worked.seasonalCases)[1]?.rawFeed).toBe("1,200")
    expect(rowsOf.parse(v2P33!.worked.seasonalCases)[1]?.elecLoad).toBe("43.8")

    const v2P34 = await readShownScreen({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id, toolId: MEB_SUMMARY },
    })

    expect(rowsOf.parse(v2P34!.worked.mebSummary)[4]).toMatchObject({
      value: "1,200",
      target: "Nominal feed + 20%",
      status: "Passed",
    })
    expect(rowsOf.parse(v2P34!.worked.unitParity)[1]?.unitOperation).toBe(
      "200-PEL: Rotary Brush Peeler"
    )
    expect(rowsOf.parse(v2P34!.worked.unitParity)[4]?.massOut).toBe("495.6")

    // Version 1 STILL shows old energy rows, old seasonal cases, old summary, old parity and old chart!
    const v1P33 = await readShownScreen({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id, toolId: ENERGY_BALANCE, version: "1" },
    })

    expect(rowsOf.parse(v1P33!.worked.energyBalances)[1]?.unitOperation).toBe(
      "200-PEL: Abrasive Drum Peeler"
    )
    expect(rowsOf.parse(v1P33!.worked.seasonalCases)[1]?.rawFeed).toBe("1,150")
    expect(rowsOf.parse(v1P33!.worked.seasonalCases)[1]?.elecLoad).toBe(
      "41.975"
    )

    const v1P34 = await readShownScreen({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id, toolId: MEB_SUMMARY, version: "1" },
    })

    expect(rowsOf.parse(v1P34!.worked.mebSummary)[4]).toMatchObject({
      value: "1,150",
      target: "Nominal feed + 15%",
      status: "Passed",
    })
    expect(rowsOf.parse(v1P34!.worked.unitParity)[1]?.unitOperation).toBe(
      "200-PEL: Abrasive Drum Peeler"
    )
    expect(rowsOf.parse(v1P34!.worked.unitParity)[4]?.massOut).toBe("496")

    // Version 1 PDF chart keeps old unit name and old massOut 496.
    const { content: v1Pdf } = await screenContent({
      ctx: ctx(team.kwaku),
      input: { recordId: p34Id, version: "1" },
      now: NOW,
    })

    const v1Chart = v1Pdf.sections.find((s) => s.kind === "diagram")

    expect(v1Chart?.kind).toBe("diagram")

    if (v1Chart?.kind === "diagram" && v1Chart.drawing.kind === "chart") {
      expect(v1Chart.drawing.points[1]?.name).toBe(
        "200-PEL: Abrasive Drum Peeler"
      )
      expect(v1Chart.drawing.points[4]?.values[1]?.value).toBe(496)
    }
  })

  it("refuses outsiders and IMHOGEN staff, and keeps supervisor read-only", async () => {
    for (const toolId of [ENERGY_BALANCE, MEB_SUMMARY]) {
      expect(
        await refused(
          readShownScreen({
            ctx: ctx(team.ama),
            input: { projectId: team.id, toolId },
          })
        )
      ).toBe("Page not found")

      expect(
        await readShownScreen({
          ctx: ctx(team.lecturer),
          input: { projectId: team.id, toolId },
        })
      ).toBeDefined()
    }

    expect(
      await refused(
        world.edit(team, team.lecturer, ENERGY_BALANCE, (payload) => ({
          ...payload,
          turndownLoad: 50,
        }))
      )
    ).not.toBe("it was not refused")

    expect(
      await refused(
        world.edit(team, team.lecturer, MEB_SUMMARY, (payload) => ({
          ...payload,
          sizingNotes: "Changed by supervisor",
        }))
      )
    ).not.toBe("it was not refused")
  })
})
