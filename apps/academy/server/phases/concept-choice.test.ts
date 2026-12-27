import type { JsonObject } from "@imhogen/engine/db/schema"
import {
  itemGridOf,
  itemGridsOf,
  type ItemGridValue,
} from "@imhogen/engine/fields/item-grid"
import { getTool } from "@imhogen/engine/tools/registry"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import { tableOf } from "@/lib/gate"
import {
  BELIEVE_AND_PUGH,
  CONCEPT_SYNTHESIS,
  MORPH_MATRIX,
  ORGANS,
} from "@/lib/tool-id"
import { typedProblems } from "@/lib/typed-problems"
import { screenContent } from "@/server/pdf/screen-pdf"

import { approvedWinner } from "./approved-winner"
import { screenWithLists } from "./pick-lists"
import { readShownScreen } from "./shown-screen"
import { createReviewWorld, refused, withCell, type Team } from "./testing"
import { at } from "./testing-marks"

// Each test takes a project through at least one approval.
vi.setConfig({ testTimeout: 40_000 })

const world = createReviewWorld()

const { database, ctx } = world

let team: Team

beforeEach(async () => {
  team = await world.setUp()
  await world.submitted(team)
  await world.approve(team, team.lecturer, { now: at(1) })
  await world.fillConcepts(team)
  await world.setLimit(team, "budget_cap", "4800")
})

afterAll(async () => {
  await database.pool.end()
})

const edit = (toolId: string, change: (payload: JsonObject) => JsonObject) =>
  world.edit(team, team.kwaku, toolId, change)

const editGrid = (
  toolId: string,
  key: string,
  change: (grid: ItemGridValue) => void
) =>
  edit(toolId, (payload) => {
    const grid = itemGridOf(payload[key])

    change(grid)

    return { ...payload, [key]: grid }
  })

const payloadOf = async (toolId: string) =>
  (await world.records(team)).find((record) => record.toolId === toolId)!
    .payload

const cellsOf = async (toolId: string, key: string) =>
  itemGridOf((await payloadOf(toolId))[key]).cells

const shown = async (toolId: string, version?: string) =>
  (await readShownScreen({
    ctx: ctx(team.kwaku),
    input: { projectId: team.id, toolId, version },
  }))!

const page = () => world.view(team, team.kwaku, "02B")

const checkOf = async (id: string) =>
  (await page()).checks.find((check) => check.id === id)!

const wrongOn = async (toolId: string) =>
  (await page()).screens.find((screen) => screen.toolId === toolId)!.wrong

const problemsOn = async (toolId: string) => {
  const { values, tool, around } = await shown(toolId)

  return typedProblems(toolId, values, tool, around).map(
    ({ message }) => message
  )
}

const verdicts = async (version?: string) =>
  tableOf((await shown(CONCEPT_SYNTHESIS, version)).worked, "concepts").map(
    ({ id, verdict }) => [id, verdict]
  )

const winners = async (version?: string) =>
  tableOf((await shown(BELIEVE_AND_PUGH, version)).worked, "result").flatMap(
    ({ concept, result }) => (result === "Winner" ? [concept] : [])
  )

const winnerOnOrgans = async (version?: string) =>
  (await shown(ORGANS, version)).worked.winningConcept

const rowsWithout = (payload: JsonObject, table: string, id: string) =>
  tableOf(payload, table).filter((row) => row.id !== id)

const renameFirstOption = () =>
  edit(MORPH_MATRIX, (payload) => {
    const [first, ...others] = tableOf(payload, "matrix")
    const [, ...options] = tableOf(first, "options")

    return {
      ...payload,
      matrix: [
        { ...first, options: [{ solution: "Steel drum" }, ...options] },
        ...others,
      ],
    }
  })

const DUAL_DRUM = "C1 Modular Dual-Drum Abrasive Peeler + Perforated Grater"

const BRUSH = "C2 Single-Chamber Brush Peeler & Hammermill Combo"

const THIRD = "C3 PLC-Indexed Carborundum Peeler + Servo Grater"

async function approveConcepts(minutes: number) {
  await world.signAll(team, "02B")
  await world.submit(team, team.kwaku, at(minutes), "02B")
  await world.approve(team, team.lecturer, {
    workbook: "02B",
    now: at(minutes + 1),
  })
}

describe("the concepts", () => {
  it("list only the Fixed specifications", async () => {
    const tool = await screenWithLists(
      database,
      team.id,
      getTool(CONCEPT_SYNTHESIS)!
    )

    const table = tool.fields.find(({ key }) => key === "concepts")

    const column =
      table?.type === "table"
        ? table.columns.find(({ key }) => key === "notMet")
        : undefined

    const options = column?.type === "select" ? column.options : []

    const { payload } = (await world.records(team)).find(
      ({ toolId }) => toolId === "02A-P1.6"
    )!

    const fixed = tableOf(payload, "specifications").filter(
      ({ priority }) => priority === "F"
    )

    expect(options).toEqual(
      fixed.map(({ id, parameter }) => `${id}: ${parameter}`)
    )
    expect(options).toContain("DS-002: Maximum useful tuber flesh peel loss")
    expect(options.length).toBeLessThan(
      tableOf(payload, "specifications").length
    )
  })

  it("keep their picks and scores when one is added and another removed", async () => {
    const path = await cellsOf(CONCEPT_SYNTHESIS, "path")
    const scores = await cellsOf(BELIEVE_AND_PUGH, "pugh")

    await edit(CONCEPT_SYNTHESIS, (payload) => {
      return {
        ...payload,
        concepts: [
          ...rowsWithout(payload, "concepts", "C2"),
          { name: "Hand crank" },
        ],
        // Picked before the first save gave the row its ID.
        path: {
          own: {},
          cells: { ...path, "#2": { "MR-01": path.C2!["MR-01"]! } },
        },
      }
    })

    expect(await cellsOf(CONCEPT_SYNTHESIS, "path")).toEqual({
      C1: path.C1,
      C3: path.C3,
      C4: { "MR-01": path.C2!["MR-01"] },
    })

    const { tool, worked } = await shown(BELIEVE_AND_PUGH)

    expect(
      itemGridsOf(tool.fields)[0]!.sources!.items.map(({ id }) => id)
    ).toEqual(["C1", "C3", "C4"])
    expect(worked.noWinner).toBe("C4 is not fully scored or screened yet.")
    // Kept until the next save, and counted nowhere.
    expect(await cellsOf(BELIEVE_AND_PUGH, "pugh")).toEqual(scores)
    await edit(BELIEVE_AND_PUGH, (payload) => payload)
    expect(await cellsOf(BELIEVE_AND_PUGH, "pugh")).toEqual({
      C1: scores.C1,
      C3: scores.C3,
    })
    // The missing scores of C4 in both matrices.
    expect(await wrongOn(BELIEVE_AND_PUGH)).toBe(2)
  })

  it("have a wrong pick once its option is renamed, until it is picked again", async () => {
    await renameFirstOption()

    expect(await problemsOn(CONCEPT_SYNTHESIS)).toEqual([
      "C1: the option for MR-01 changed. Choose again.",
    ])
    expect(await wrongOn(CONCEPT_SYNTHESIS)).toBe(1)
    // It stays in view.
    expect((await cellsOf(CONCEPT_SYNTHESIS, "path")).C1!["MR-01"]).toEqual({
      option: {
        letter: "A",
        text: "SS304 Drum w/ Diamond-Knurled Abrasive Liner",
      },
    })

    await editGrid(CONCEPT_SYNTHESIS, "path", ({ cells }) => {
      cells.C1!["MR-01"] = { option: { letter: "A", text: "Steel drum" } }
    })
    expect(await wrongOn(CONCEPT_SYNTHESIS)).toBe(0)
  })

  it("miss a pick for a new row, and lose those of a removed one", async () => {
    await edit(MORPH_MATRIX, (payload) => {
      return {
        ...payload,
        matrix: [
          ...rowsWithout(payload, "matrix", "MR-03"),
          {
            functions: "FID-01",
            name: "Load Tubers",
            weight: 10,
            options: ["Tray", "Belt", "Bucket"].map((solution) => ({
              solution,
            })),
          },
        ],
      }
    })

    expect(await problemsOn(CONCEPT_SYNTHESIS)).toEqual(
      ["C1", "C2", "C3"].map((id) => `${id}: choose an option for MR-09.`)
    )
    expect((await checkOf("G-2.4")).problem).toBe(
      "Not screened yet: C1, C2, C3."
    )
    await edit(CONCEPT_SYNTHESIS, (payload) => payload)

    const { C1 } = await cellsOf(CONCEPT_SYNTHESIS, "path")

    expect(Object.keys(C1!)).toHaveLength(7)
    expect(C1).not.toHaveProperty("MR-03")
  })

  it("name the criteria that are not scored", async () => {
    await editGrid(BELIEVE_AND_PUGH, "believe", ({ cells }) => {
      delete cells.C2!["3"]
      delete cells.C2!["5"]!.knowledge
    })
    await editGrid(BELIEVE_AND_PUGH, "pugh", ({ cells }) => {
      delete cells.C3!["4"]
    })

    expect(await problemsOn(BELIEVE_AND_PUGH)).toEqual([
      "C2: score criteria 3 and 5.",
      "C3: score criterion 4.",
    ])
    expect(await wrongOn(BELIEVE_AND_PUGH)).toBe(2)
  })

  it("are refused with a score out of its range, too many decimals or an unknown cell", async () => {
    for (const score of [0.9, 5.1, 4.25]) {
      expect(
        await refused(
          editGrid(BELIEVE_AND_PUGH, "pugh", ({ cells }) => {
            cells.C1!["1"] = { score }
          })
        ),
        String(score)
      ).toMatch(/Score (must be a number from 1 to 5|takes at most 1 decimal)/)
    }

    expect(
      await refused(
        editGrid(BELIEVE_AND_PUGH, "believe", ({ cells }) => {
          cells.C1!["1"] = { believe: 1 }
        })
      )
    ).toContain("Not an answer of this grid")
  })

  it("need five criteria", async () => {
    await editGrid(BELIEVE_AND_PUGH, "pugh", (grid) => {
      grid.rows = ["1", "2", "3", "4"]
      grid.own["1"]!.weight = 40
    })

    expect(await problemsOn(BELIEVE_AND_PUGH)).toEqual(["Add at least 5 rows."])
    // What was answered in the removed row went with it.
    expect(Object.keys((await cellsOf(BELIEVE_AND_PUGH, "pugh")).C1!)).toEqual([
      "1",
      "2",
      "3",
      "4",
    ])
  })

  it("say nothing yet on a new screen", async () => {
    const { tool, around } = await shown(BELIEVE_AND_PUGH)

    // As the page opens it.
    const risks = Array.from({ length: 4 }, () => ({ status: "Open" }))

    expect(typedProblems(BELIEVE_AND_PUGH, { risks }, tool, around)).toEqual([])
  })
})

describe("the PDF", () => {
  it("prints the grids, the scores and the winner", async () => {
    const sectionsOf = async (toolId: string) => {
      const { id } = (await world.records(team)).find(
        (record) => record.toolId === toolId
      )!

      const { content } = await screenContent({
        ctx: ctx(team.kwaku),
        input: { recordId: id },
      })

      return content.sections
    }

    expect(await sectionsOf(CONCEPT_SYNTHESIS)).toContainEqual(
      expect.objectContaining({
        kind: "table",
        title: "Morph option path",
        columns: ["Row ID", "Function ID", "Function", DUAL_DRUM, BRUSH, THIRD],
        rows: expect.arrayContaining([
          [
            "MR-04",
            "FID-07",
            "Transmit Drive Torque",
            "A Single 2.2 kW Motor + Dual V-Belt Split Drive",
            "B Dual Independent 1.1 kW Motors",
            "C VFD Inverter + Direct Gearmotor",
          ],
        ]),
      })
    )

    const scores = await sectionsOf(BELIEVE_AND_PUGH)

    const titled = (title: string) => {
      const section = scores.find((each) => each.title === title)

      return section?.kind === "table" ? section.rows : []
    }

    expect(titled(`Believe matrix: ${DUAL_DRUM}`).slice(-2)).toEqual([
      ["Average", "", "0.905", "0.908", "0.831"],
      ["Meaning", "", "", "", "Highly reliable"],
    ])
    expect(titled("Believe matrix: Evidence")[0]).toEqual([
      "1",
      "Does the concept satisfy all Fixed (F) customer specs?",
      "Checked against each Fixed row of the specification",
    ])
    expect(titled(`Weighted Pugh matrix: ${DUAL_DRUM}`).at(-1)).toEqual([
      "Total",
      "",
      "100.0%",
      "",
      "4.79",
    ])
    expect(titled("Result")[0]!.at(-1)).toBe("Winner")

    await world.setLimit(team, "budget_cap", "3000")
    expect(await sectionsOf(BELIEVE_AND_PUGH)).toContainEqual({
      kind: "text",
      title: "",
      text: "No concept passes the screening.",
    })
  })
})

describe("the limits", () => {
  it("are followed at once while the phase is open and in review", async () => {
    expect(await winners()).toEqual([DUAL_DRUM])
    await world.setLimit(team, "min_believe_score", "0.85")
    expect((await checkOf("G-2.5")).problem).toBe(
      "C1 has a Believe score of 0.831, below 0.85."
    )
    await world.setLimit(team, "min_believe_score", "0.60")
    expect((await checkOf("G-2.5")).problem).toBeUndefined()

    await world.signAll(team, "02B")
    await world.submit(team, team.kwaku, at(2), "02B")
    await world.setLimit(team, "budget_cap", "3000")
    expect(await winners()).toEqual([])
    expect(await winnerOnOrgans()).toBe("-")
    expect((await checkOf("G-2.5")).problem).toBe(
      "No concept passes the screening."
    )
  })

  it("of an approved phase are those kept with its approval", async () => {
    await approveConcepts(2)
    await world.setLimit(team, "budget_cap", "3000")
    await world.setLimit(team, "min_believe_score", "1")

    expect((await verdicts())[0]).toEqual(["C1", "Pass"])
    expect(await winners()).toEqual([DUAL_DRUM])
    expect(await winnerOnOrgans()).toBe(DUAL_DRUM)
    expect((await approvedWinner(database, team.id))?.id).toBe("C1")
    expect((await checkOf("G-2.5")).problem).toBeUndefined()
  })
})

describe("the winner for later phases", () => {
  it("is there only while the second phase is approved, with its picks and scores", async () => {
    expect(await approvedWinner(database, team.id)).toBeUndefined()
    await world.signAll(team, "02B")
    await world.submit(team, team.kwaku, at(2), "02B")
    expect(await approvedWinner(database, team.id)).toBeUndefined()
    await world.approve(team, team.lecturer, { workbook: "02B", now: at(3) })

    const winner = await approvedWinner(database, team.id)

    expect(winner).toMatchObject({
      id: "C1",
      name: "Modular Dual-Drum Abrasive Peeler + Perforated Grater",
      cost: 3850,
      believe: 0.8305,
      pugh: 4.79,
    })
    expect(winner!.picks.map(({ row, letter }) => [row, letter])).toEqual(
      Array.from({ length: 8 }, (_, index) => [`MR-0${index + 1}`, "A"])
    )
    expect(winner!.picks[3]).toEqual({
      row: "MR-04",
      functionName: "Transmit Drive Torque",
      letter: "A",
      text: "Single 2.2 kW Motor + Dual V-Belt Split Drive",
    })

    await world.ask(team, team.kwaku, { workbook: "02B", now: at(4) })
    await world.reopen(team, team.lecturer, at(5))
    expect(await approvedWinner(database, team.id)).toBeUndefined()
  })
})

describe("an earlier version", () => {
  it("shows its own rows, picks, verdicts and winner, whatever changed since", async () => {
    await approveConcepts(2)
    await world.ask(team, team.kwaku, { workbook: "02B", now: at(4) })
    await world.reopen(team, team.lecturer, at(5))

    // Another option, C1 gone, a new concept in its place, and another budget cap.
    await renameFirstOption()
    await edit(CONCEPT_SYNTHESIS, (payload) => {
      const next = withCell(payload, "concepts", 1, {
        meetsFixed: "Yes",
        notMet: "",
      })

      const { cells } = itemGridOf(payload.path)
      const [first, ...others] = tableOf(next, "concepts")
      const copy = { ...first }

      delete copy.id

      return {
        ...next,
        concepts: [...others, { ...copy, name: "Third way", cost: 6000 }],
        path: {
          own: {},
          cells: {
            ...cells,
            "#2": {
              ...cells.C1,
              "MR-01": { option: { letter: "A", text: "Steel drum" } },
            },
          },
        },
      }
    })
    await editGrid(BELIEVE_AND_PUGH, "pugh", ({ cells }) => {
      cells.C4 = structuredClone(cells.C3!)
    })
    await editGrid(BELIEVE_AND_PUGH, "believe", ({ cells }) => {
      cells.C4 = structuredClone(cells.C3!)
    })
    await world.setLimit(team, "budget_cap", "5000")
    await world.setLimit(team, "min_believe_score", "0.60")
    await approveConcepts(6)

    expect(await verdicts()).toEqual([
      ["C2", "Pass"],
      ["C3", "Fail: GHS 4,400 over the budget cap"],
      ["C4", "Fail: GHS 1,000 over the budget cap"],
    ])
    expect(await winners()).toEqual([BRUSH])
    expect(await winnerOnOrgans()).toBe(BRUSH)

    expect(await verdicts("1")).toEqual([
      ["C1", "Pass"],
      ["C2", "Conditional: does not meet every Fixed spec"],
      ["C3", "Fail: GHS 4,600 over the budget cap"],
    ])
    expect(await winners("1")).toEqual([DUAL_DRUM])
    expect(await winnerOnOrgans("1")).toBe(DUAL_DRUM)

    const { tool, values, around } = await shown(CONCEPT_SYNTHESIS, "1")
    const [path] = itemGridsOf(tool.fields)

    expect(path!.sources!.rows[0]!.options[0]!.text).toBe(
      "SS304 Drum w/ Diamond-Knurled Abrasive Liner"
    )
    expect(itemGridOf(values.path).cells).toHaveProperty("C1")
    expect(
      typedProblems(
        CONCEPT_SYNTHESIS,
        { path: values.path!, concepts: values.concepts! },
        {
          fields: [path!],
        },
        around
      )
    ).toEqual([])
  })
})
