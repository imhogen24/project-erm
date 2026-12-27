import { and, eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it } from "vitest"
import { z } from "zod"

import { toolRecords } from "@/db/schema"
import { DESIGN_BASIS, MASS_BALANCE } from "@/lib/tool-id"
import { flourLine } from "@/scripts/db/samples/rdp-414"
import { fillScreens } from "@/scripts/db/seed-screens"
import { screenDataOf } from "@/server/data/screen-data"
import { screenContent } from "@/server/pdf/screen-pdf"
import { NOW } from "@/server/projects/testing"

import { readShownScreen } from "./shown-screen"
import { createReviewWorld, withCell, type Team } from "./testing"

const world = createReviewWorld()

const { database, ctx } = world

const workbook = "03C"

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

describe("P3.2 versions, PDF, and Export data", () => {
  it("keeps version 1's old limit, unit names and results after an approved change, and exports worked-out values to PDF and JSON", async () => {
    const p32Id = await recordIdOf(MASS_BALANCE)

    // Verify Export data holds worked-out values.
    const { data } = await screenDataOf({
      ctx: ctx(team.kwaku),
      input: { recordId: p32Id },
      now: NOW,
    })

    expect(data.worked_out).toMatchObject({
      unitsClosed: "5 of 5",
      largestUnitError: "0.000%",
      largestPlantError: "0.000%",
    })
    expect(rowsOf.parse(data.worked_out.plantClosure)).toHaveLength(3)
    expect(rowsOf.parse(data.worked_out.unitClosures)).toHaveLength(5)
    expect(rowsOf.parse(data.worked_out.streams)[0]).toEqual({
      totalFlow: "1,000",
      moistureWb: "68.0%",
      moistureDb: "212.5%",
    })

    // Verify PDF holds worked-out values and full unit names.
    const { content } = await screenContent({
      ctx: ctx(team.kwaku),
      input: { recordId: p32Id },
      now: NOW,
    })

    const tables = content.sections.filter((s) => s.kind === "table")
    const streamTable = tables[0]!
    const plantTable = tables[1]!
    const unitTable = tables[2]!

    expect(streamTable.kind === "table" && streamTable.rows[0]).toContain(
      "UOP-01: 100-WSH: Rotary Drum Washer"
    )
    expect(streamTable.kind === "table" && streamTable.rows[0]).toContain(
      "212.5%"
    )
    expect(plantTable.kind === "table" && plantTable.rows[2]).toEqual([
      "Total mass",
      "2,500",
      "2,500",
      "0.000%",
      "0.5%",
      "Closed",
    ])
    expect(unitTable.kind === "table" && unitTable.rows[1]).toContain(
      "200-PEL: Abrasive Drum Peeler"
    )

    // Tick REL-01 to REL-04, sign all roles, submit, and approve phase 03C.
    await world.tick(team, team.kwaku, "REL-01", true, workbook)
    await world.tick(team, team.kwaku, "REL-02", true, workbook)
    await world.tick(team, team.kwaku, "REL-03", true, workbook)
    await world.tick(team, team.kwaku, "REL-04", true, workbook)
    await world.signAll(team, workbook)
    await world.submit(team, team.kwaku, NOW, workbook)
    await world.approve(team, team.lecturer, { workbook, now: NOW })

    // Request and approve a change, raise the closure limit to 5%, rename UOP-02, and change S-07 water to 45.
    await world.ask(team, team.kwaku, {
      workbook,
      now: NOW,
      reason: "Update peeler name and dryer stream",
      screens: [DESIGN_BASIS, MASS_BALANCE],
    })
    await world.reopen(team, team.lecturer, NOW)
    await world.setLimit(team, "balance_closure_limit", "5")
    await world.edit(team, team.esi, DESIGN_BASIS, (payload) =>
      withCell(payload, "unitOperations", 1, {
        name: "200-PEL: Rotary Brush Peeler",
      })
    )
    await world.edit(team, team.esi, MASS_BALANCE, (payload) =>
      withCell(payload, "streams", 6, { water: 45 })
    )

    // Current open-for-change screen uses the new limit (5%), new unit name, and new water.
    const nowShown = await readShownScreen({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id, toolId: MASS_BALANCE },
    })

    expect(rowsOf.parse(nowShown!.worked.plantClosure)[0]?.limit).toBe("5%")
    expect(rowsOf.parse(nowShown!.worked.unitClosures)[1]?.unitOperation).toBe(
      "200-PEL: Rotary Brush Peeler"
    )
    expect(rowsOf.parse(nowShown!.worked.unitClosures)[4]?.unitGate).toBe(
      "Closed"
    )

    // Version 1 keeps its old limit (0.5%), old UOP-02 name, and old 0.000% results!
    const v1Shown = await readShownScreen({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id, toolId: MASS_BALANCE, version: "1" },
    })

    expect(rowsOf.parse(v1Shown!.worked.plantClosure)[0]?.limit).toBe("0.5%")
    expect(rowsOf.parse(v1Shown!.worked.unitClosures)[1]?.unitOperation).toBe(
      "200-PEL: Abrasive Drum Peeler"
    )
    expect(v1Shown!.worked.largestUnitError).toBe("0.000%")

    // Version 1's pick list also keeps UOP-02's version 1 name!
    const streamsField = v1Shown!.tool.fields.find((f) => f.key === "streams")!

    expect(
      streamsField.type === "table" &&
        streamsField.columns.find((c) => c.key === "fromUnit")
    ).toMatchObject({
      options: expect.arrayContaining([
        "UOP-02: 200-PEL: Abrasive Drum Peeler",
      ]),
    })
  })
})
