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
import { fillScreens } from "@/scripts/db/seed-screens"
import { flourLine } from "@/scripts/db/samples/rdp-414"

import { readShownScreen } from "./shown-screen"
import { createReviewWorld, refused, withCell, type Team } from "./testing"

// The first phase of a new process line on the server: who may type on P3.1, what the
// phase page counts of it, and what stays as the app gave it.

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

const view = () => world.view(team, team.kwaku, workbook)

const checksNow = async () =>
  (await view()).checks.map(({ id, found, problem }) => [id, found, problem])

const wrongNow = async () => (await view()).screens[0]!.wrong

const rowsNow = async (table: string) => {
  const [record] = await database
    .select({ payload: toolRecords.payload })
    .from(toolRecords)
    .where(
      and(
        eq(toolRecords.projectId, team.id),
        eq(toolRecords.toolId, DESIGN_BASIS)
      )
    )

  return rowsOf.parse(record!.payload[table])
}

describe("P3.1 on the phase page", () => {
  it("passes all checks with the sample, and misses nothing", async () => {
    expect(await checksNow()).toEqual([
      ["CHK-01", "8 of 8 locked, dry solids in 320 kg/hr", undefined],
      ["CHK-02", "5 of 5 tagged, 2 custom", undefined],
      ["CHK-03", "5 of 5 units closed, largest error 0.000%", undefined],
      ["CHK-04", "1,000 kg/hr in, product at 12.0% moisture", undefined],
      ["CHK-05", "5 of 5 units closed, plant error 0.000%", undefined],
      ["CHK-06", "139.5 kW for 125.8 kW of evaporation", undefined],
      ["CHK-07", "Peak feed 1,150 kg/hr", undefined],
    ])
    expect((await view()).screens).toMatchObject([
      { toolId: DESIGN_BASIS, wrong: 0 },
      { toolId: MASS_BALANCE, wrong: 0 },
      { toolId: ENERGY_BALANCE, wrong: 0 },
      { toolId: MEB_SUMMARY, wrong: 0 },
    ])
  })

  it("counts an empty canvas and a number out of its range, and fails by name", async () => {
    await world.edit(team, team.kwaku, DESIGN_BASIS, (payload) =>
      Object.fromEntries(
        Object.entries(payload).filter(([key]) => key !== "flowDiagram")
      )
    )
    expect(await wrongNow()).toBe(1)

    await world.edit(team, team.esi, DESIGN_BASIS, (payload) =>
      withCell(payload, "designBasis", 1, { value: 100 })
    )
    expect(await wrongNow()).toBe(2)
    expect((await checksNow())[0]).toEqual([
      "CHK-01",
      "7 of 8 locked, dry solids in -",
      "Not complete: PDB-02.",
    ])
  })

  it("names what is Pending and what is not on the diagram", async () => {
    await world.edit(team, team.abena, DESIGN_BASIS, (payload) =>
      withCell(
        withCell(payload, "otherParameters", 1, { lock: "Pending" }),
        "unitOperations",
        3,
        { tagged: "No" }
      )
    )
    expect((await checksNow()).slice(0, 2)).toEqual([
      [
        "CHK-01",
        "7 of 8 locked, dry solids in 320 kg/hr",
        "Not locked: OPB-02.",
      ],
      ["CHK-02", "4 of 5 tagged, 2 custom", "Not on the diagram: UOP-04."],
    ])
  })
})

describe("the rows of P3.1", () => {
  it("keep the fixed names, whatever is sent", async () => {
    expect(
      await refused(
        world.edit(team, team.kwaku, DESIGN_BASIS, (payload) =>
          withCell(payload, "designBasis", 0, { parameter: "Other" })
        )
      )
    ).not.toBe("it was not refused")
    expect((await rowsNow("designBasis"))[0]).toMatchObject({
      id: "PDB-01",
      parameter: "Raw Feed Rate",
    })
  })

  it("keep the ID of a moved unit, and give a new parameter the next one", async () => {
    await world.edit(team, team.kwaku, DESIGN_BASIS, (payload) => {
      const [one, two, three, ...rest] = rowsOf.parse(payload.unitOperations)

      return {
        ...payload,
        unitOperations: [one!, three!, two!, ...rest],
        otherParameters: [
          ...rowsOf.parse(payload.otherParameters),
          { parameter: "Product rate" },
        ],
      }
    })
    expect((await rowsNow("unitOperations")).map(({ id }) => id)).toEqual([
      "UOP-01",
      "UOP-03",
      "UOP-02",
      "UOP-04",
      "UOP-05",
    ])
    expect((await rowsNow("otherParameters")).map(({ id }) => id)).toEqual([
      "OPB-01",
      "OPB-02",
      "OPB-03",
    ])
  })
})

describe("who sees P3.1", () => {
  const read = (person: string) =>
    readShownScreen({
      ctx: ctx(person),
      input: { projectId: team.id, toolId: DESIGN_BASIS },
    })

  it("is nobody outside the project, IMHOGEN's staff included", async () => {
    expect(await read(team.esi)).toBeDefined()
    expect(await refused(read(team.ama))).toBe("Page not found")
  })

  it("is the team and its supervisor, who changes nothing", async () => {
    expect(await read(team.lecturer)).toBeDefined()
    expect(
      await refused(
        world.edit(team, team.lecturer, DESIGN_BASIS, (payload) =>
          withCell(payload, "designBasis", 0, { value: 5 })
        )
      )
    ).not.toBe("it was not refused")
    expect((await rowsNow("designBasis"))[0]).toMatchObject({ value: 1000 })
  })
})
