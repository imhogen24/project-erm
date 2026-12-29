import type { JsonObject } from "@imhogen/engine/db/schema"
import { brokenIdPicks } from "@imhogen/engine/tools/registry"
import { describe, expect, it } from "vitest"

import {
  IN_CYCLE,
  NEED_PART_OR_CHILD,
  NEED_ROOT,
  SECOND_ROOT,
  TOO_DEEP,
  treeNodesOf,
} from "@/lib/assembly-tree"
import { ABOVE_ZERO } from "@/lib/calculations"
import { WHOLE_NUMBER } from "@/lib/definitive-spec"
import { tableOf, type GateWork } from "@/lib/gate"
import { gateOf } from "@/lib/gates"
import { liveValues, problemsIn, screensRead } from "@/lib/live-values"
import { lineCostOf, lineMassOf, partsTotalsOf } from "@/lib/parts-list"
import { startingLimits, type LimitsNow } from "@/lib/project-limits"
import { ASSY_TREE, MASTER_BOM } from "@/lib/tool-id"
import { registeredTools } from "@/lib/tools"
import { typedProblems } from "@/lib/typed-problems"
import { sampleAssyTreeSaved, sampleMasterBomSaved } from "@/samples/parts"

import { assyTree } from "./assy-tree"
import { masterBom } from "./master-bom"

const bom = sampleMasterBomSaved

const tree = sampleAssyTreeSaved

const limits: LimitsNow = {
  ...startingLimits,
  budget_cap: 4200,
  max_dry_mass: 65,
}

type Cells = Record<string, string | number | null>

// The answers with some cells of one row changed, the row found by its ID.
const changed = (
  payload: JsonObject,
  table: string,
  id: string,
  cells: Cells,
  key = "id"
): JsonObject => ({
  ...payload,
  [table]: tableOf(payload, table).map((row) =>
    row[key] === id ? { ...row, ...cells } : row
  ),
})

const without = (
  payload: JsonObject,
  table: string,
  id: string,
  key = "id"
): JsonObject => ({
  ...payload,
  [table]: tableOf(payload, table).filter((row) => row[key] !== id),
})

const part = (id: string, cells: Cells, from = bom) =>
  changed(from, "parts", id, cells)

const node = (id: string, cells: Cells, from = tree) =>
  changed(from, "nodes", id, cells)

const change = (id: string, cells: Cells, from = bom) =>
  changed(from, "changes", id, cells, "hotspot")

type Given = {
  bom?: JsonObject
  tree?: JsonObject
  limits?: Partial<LimitsNow>
}

const workOf = (given: Given): GateWork => ({
  records: {
    [MASTER_BOM]: given.bom ?? bom,
    [ASSY_TREE]: given.tree ?? tree,
  },
  limits: { ...limits, ...given.limits },
})

const run = (id: string, given: Given = {}) =>
  gateOf("02E")
    .checks.find((check) => check.id === id)!
    .run(workOf(given))

const totals = (toolId: string, given: Given = {}) => {
  const work = workOf(given)

  return liveValues(toolId, work.records[toolId]!, work)!
}

// What the server refuses beyond the cells' own rules, by the row's ID.
const refused = (toolId: string, table: string, given: Given) => {
  const work = workOf(given)
  const values = work.records[toolId]!

  return problemsIn(toolId, values, work).map(({ row, column, message }) => [
    tableOf(values, table)[row!]!.id,
    column,
    message,
  ])
}

const wrongParts = (given: Given) => refused(MASTER_BOM, "parts", given)

const wrongNodes = (given: Given) => refused(ASSY_TREE, "nodes", given)

const levels = (given: Given) => {
  const { nodes } = treeNodesOf(workOf(given).records)

  return Object.fromEntries(nodes.map(({ id, level }) => [id, level]))
}

const outline = (given: Given = {}) =>
  String(totals(ASSY_TREE, given).outline).split("\n")

const MOTOR = "BOM-09"

describe("a line of the parts list", () => {
  it.each([
    [1, 13.8, 390, 13.8, 390],
    [4, 0.85, 85, 3.4, 340],
    [4, 0.15, 20, 0.6, 80],
    [3, 0.1, 0.1, 0.3, 0.3],
    // Half a pesewa goes up, whatever a computer makes of 1.005.
    [1, 1, 1.005, 1, 1.01],
  ])("%d of %d kg at GHS %d", (quantity, unitMass, unitCost, mass, cost) => {
    expect(lineMassOf({ quantity, unitMass })).toBe(mass)
    expect(lineCostOf({ quantity, unitCost })).toBe(cost)
  })

  it.each<Cells>([
    { unitMass: 2, unitCost: 2 },
    { quantity: 1.5, unitMass: 2, unitCost: 2 },
    { quantity: 0, unitMass: 2, unitCost: 2 },
    { quantity: 2, unitMass: 0, unitCost: 0 },
    { quantity: 2 },
  ])("is not worked out for %j", (row) => {
    expect(lineMassOf(row)).toBeUndefined()
    expect(lineCostOf(row)).toBeUndefined()
  })

  it("is shown in its row", () => {
    expect(tableOf(totals(MASTER_BOM), "parts")[4]).toEqual({
      totalMass: "3.4",
      totalCost: "GHS 340.00",
    })
  })
})

describe("the totals of the parts list", () => {
  it("are the sheet's", () => {
    expect(totals(MASTER_BOM)).toMatchObject({
      partsCount: "18",
      madeCount: "11",
      boughtCount: "7",
      piecesCount: "24",
      totalMass: "57.6 kg",
      maxDryMass: "65 kg",
      massLeft: "7.4 kg left",
      madeCost: "GHS 2,445",
      boughtCost: "GHS 1,680",
      totalCost: "GHS 4,125",
      budgetCap: "GHS 4,200",
      budgetLeft: "GHS 75 left",
      changesInPartsList: "3 of 3",
    })
  })

  it.each([
    [MOTOR, { unitCost: 835 }, "GHS 4,200", "0 left", "57.6 kg", "7.4 kg left"],
    [
      MOTOR,
      { unitCost: 840 },
      "GHS 4,205",
      "GHS 5 over",
      "57.6 kg",
      "7.4 kg left",
    ],
    [
      "BOM-01",
      { unitMass: 21.3 },
      "GHS 4,125",
      "GHS 75 left",
      "65.1 kg",
      "0.1 kg over",
    ],
    [
      "BOM-01",
      { unitMass: 21.2 },
      "GHS 4,125",
      "GHS 75 left",
      "65 kg",
      "0 left",
    ],
    // A row with a wrong number counts as nothing.
    [
      MOTOR,
      { quantity: 1.5 },
      "GHS 3,365",
      "GHS 835 left",
      "47.8 kg",
      "17.2 kg left",
    ],
  ])(
    "with %s on %j",
    (id, cells, totalCost, budgetLeft, totalMass, massLeft) => {
      expect(totals(MASTER_BOM, { bom: part(id, cells) })).toMatchObject({
        totalCost,
        budgetLeft,
        totalMass,
        massLeft,
      })
    }
  )

  it("say Not set for a limit nobody set", () => {
    expect(
      totals(MASTER_BOM, { limits: { budget_cap: null, max_dry_mass: null } })
    ).toMatchObject({
      budgetCap: "Not set",
      budgetLeft: "Not set",
      maxDryMass: "Not set",
      massLeft: "Not set",
    })
  })

  it("take only saved answers and limits, for later phases", () => {
    expect(partsTotalsOf(bom, limits)).toMatchObject({
      totalMass: 57.6,
      totalCost: 4125,
    })
  })
})

describe("G-5.1, the parts list", () => {
  it("passes on the sheet's 18", () => {
    expect(run("G-5.1")).toEqual({ found: "18 parts, 11 made, 7 bought" })
  })

  it("says too few rows first, then what is not complete", () => {
    expect(
      run("G-5.1", {
        bom: part("BOM-03", { material: "" }, without(bom, "parts", "BOM-18")),
      }).problem
    ).toBe("17 of 18 parts. Not complete: BOM-03.")
  })

  it.each<Cells>([
    { partNumber: "" },
    { name: "" },
    { subAssembly: "" },
    { level: "" },
    { quantity: null },
    { quantity: 1.5 },
    { makeBuy: "" },
    { material: "" },
    { unitMass: 0 },
    { unitCost: -1 },
  ])("fails for a part with %j", (cells) => {
    expect(run("G-5.1", { bom: part("BOM-03", cells) }).problem).toBe(
      "Not complete: BOM-03."
    )
  })

  it("fails for two parts with one number", () => {
    expect(
      run("G-5.1", { bom: part("BOM-02", { partNumber: "iga-cp-frm-001 " }) })
        .problem
    ).toBe("Not complete: BOM-01, BOM-02.")
  })

  it("names five at most", () => {
    const empty = {
      ...bom,
      parts: tableOf(bom, "parts").map(({ id }, index) =>
        index < 8 ? { id: id! } : tableOf(bom, "parts")[index]!
      ),
    }

    expect(run("G-5.1", { bom: empty }).problem).toBe(
      "Not complete: BOM-01, BOM-02, BOM-03, BOM-04, BOM-05 and 3 more."
    )
  })
})

describe("G-5.2 and G-5.3, the limits", () => {
  it("pass within them, and at them", () => {
    expect(run("G-5.2")).toEqual({
      found: "GHS 4,125",
      note: "75 below the cap",
    })
    expect(run("G-5.3")).toEqual({
      found: "57.6 kg",
      note: "7.4 below the limit",
    })
    expect(run("G-5.2", { bom: part(MOTOR, { unitCost: 835 }) })).toEqual({
      found: "GHS 4,200",
    })
    expect(run("G-5.3", { bom: part("BOM-01", { unitMass: 21.2 }) })).toEqual({
      found: "65 kg",
    })
  })

  it("fail over them, by how much", () => {
    expect(run("G-5.2", { bom: part(MOTOR, { unitCost: 840 }) }).problem).toBe(
      "The parts cost GHS 4,205, GHS 5 over the budget cap."
    )
    expect(
      run("G-5.3", { bom: part("BOM-01", { unitMass: 21.3 }) }).problem
    ).toBe("The parts weigh 65.1 kg, 0.1 kg over the maximum dry mass.")
  })

  it.each([
    [
      13.81234,
      "57.612 kg",
      "7.388 kg left",
      { found: "57.612 kg", note: "7.388 below the limit" },
    ],
    [
      21.2004,
      "65 kg",
      "0.0004 kg over",
      {
        found: "65 kg",
        problem: "The parts weigh 65 kg, 0.0004 kg over the maximum dry mass.",
      },
    ],
    [
      21.1996,
      "65 kg",
      "0.0004 kg left",
      { found: "65 kg", note: "0.0004 below the limit" },
    ],
  ])(
    "show a frame of %d kg with three decimals at most, and never 0 for a rest",
    (unitMass, totalMass, massLeft, check) => {
      const heavy = part("BOM-01", { unitMass })

      expect(totals(MASTER_BOM, { bom: heavy })).toMatchObject({
        totalMass,
        massLeft,
      })
      expect(run("G-5.3", { bom: heavy })).toEqual(check)
    }
  )

  it("fail while they are not set", () => {
    expect(run("G-5.2", { limits: { budget_cap: null } }).problem).toBe(
      "The budget cap is not set. Ask your supervisor to set it."
    )
    expect(run("G-5.3", { limits: { max_dry_mass: null } }).problem).toBe(
      "The maximum dry mass is not set. Ask your supervisor to set it."
    )
  })
})

describe("G-5.4, the simulation changes", () => {
  it("passes when each hotspot is on Yes", () => {
    expect(run("G-5.4")).toEqual({ found: "3 of 3" })
  })

  it("needs no part, as a hotspot may have needed no change", () => {
    expect(
      run("G-5.4", { bom: change("OPT-03", { partsChanged: "" }) })
    ).toEqual({ found: "3 of 3" })
  })

  it("names the hotspots on No and those with no row", () => {
    expect(
      run("G-5.4", { bom: change("OPT-03", { inPartsList: "No" }) })
    ).toEqual({
      found: "2 of 3",
      problem: "Not in the parts list yet: OPT-03.",
    })
    expect(
      run("G-5.4", { bom: without(bom, "changes", "OPT-02", "hotspot") })
    ).toEqual({ found: "2 of 3", problem: "No row for: OPT-02." })
  })

  it("does not count a row that names a removed part, or a hotspot twice", () => {
    expect(run("G-5.4", { bom: without(bom, "parts", "BOM-12") }).problem).toBe(
      "Not in the parts list yet: OPT-03."
    )

    const rows = tableOf(bom, "changes")

    expect(
      run("G-5.4", { bom: { ...bom, changes: [...rows, rows[0]!] } }).problem
    ).toBe("Not in the parts list yet: OPT-01.")
  })

  it("passes when the fourth phase holds no hotspot", () => {
    for (const hotspots of [[], null]) {
      expect(run("G-5.4", { bom: { ...bom, hotspots, changes: [] } })).toEqual({
        found: "No changes to carry over",
      })
    }
  })

  it("fills in the CAD Modification from the hotspot, nothing for a gone one", () => {
    const rows = (from: JsonObject) =>
      tableOf(totals(MASTER_BOM, { bom: from }), "changes").map(
        ({ modification }) => modification
      )

    expect(rows(bom)[2]).toBe(
      "Thickened SS304 hood 1.5 -> 2.0 mm & added 3rd mount tab (>45 Hz)"
    )
    expect(rows(change("OPT-03", { hotspot: "OPT-09" }))[2]).toBe("")
  })
})

describe("the level of a node", () => {
  it("is one below its parent", () => {
    expect(levels({})).toMatchObject({
      "ND-01": "L0",
      "ND-02": "L1",
      "ND-03": "L2",
      "ND-04": "L1",
    })
  })

  // A loaded file may have a chain as long as itself.
  it("follows a very long chain once", () => {
    const COUNT = 20_000

    const chain = {
      nodes: Array.from({ length: COUNT }, (_, index) => ({
        id: `ND-${index}`,
        parent: index === 0 ? "-" : `ND-${index - 1}`,
      })),
    }

    const { nodes } = treeNodesOf({ [ASSY_TREE]: chain })

    expect(nodes.filter(({ level }) => level.startsWith("L"))).toHaveLength(5)
  }, 10_000)

  it("goes down to L4 and no further", () => {
    const deep = node(
      "ND-09",
      { parent: "ND-07" },
      node("ND-07", { parent: "ND-05" }, node("ND-05", { parent: "ND-03" }))
    )

    expect(levels({ tree: deep })).toMatchObject({
      "ND-03": "L2",
      "ND-05": "L3",
      "ND-07": "L4",
      "ND-09": "-",
    })
    expect(wrongNodes({ tree: deep })).toContainEqual([
      "ND-09",
      "parent",
      TOO_DEEP,
    ])
  })

  it("is - with no parent, under a node with none, and under a removed one", () => {
    expect(levels({ tree: node("ND-02", { parent: "" }) })).toMatchObject({
      "ND-02": "-",
      "ND-03": "-",
      "ND-04": "L1",
    })
    expect(levels({ tree: without(tree, "nodes", "ND-02") })["ND-03"]).toBe("-")
  })

  it("is - in a circle and under it, and only the circle is wrong", () => {
    const circle = node(
      "ND-04",
      { parent: "ND-03" },
      node("ND-02", { parent: "ND-03" })
    )

    expect(levels({ tree: circle })).toMatchObject({
      "ND-02": "-",
      "ND-03": "-",
      "ND-04": "-",
      "ND-05": "-",
    })
    expect(
      wrongNodes({ tree: circle }).filter(([, , says]) => says === IN_CYCLE)
    ).toEqual([
      ["ND-02", "parent", IN_CYCLE],
      ["ND-03", "parent", IN_CYCLE],
    ])
  })
})

describe("the outline", () => {
  it("has each node after its parent, a dash for each level", () => {
    expect(outline()).toHaveLength(15)
    expect(outline().slice(0, 4)).toEqual([
      "L0 IGA-CP-000 Automated Cassava Peeler & Grater Prototype (Top Assembly)",
      "– L1 SUB-FRM-100 Base Frame, Top Deck & Leveling Feet Sub-Assembly",
      "– – L2 IGA-CP-FRM-001/002 40x40x3 SHS Weldment + AISI 304 Hopper + 4x M10 Feet",
      "– L1 SUB-PLR-200 Abrasive Peeling Drum, Shaft & Bearings Sub-Assembly",
    ])
  })

  it("moves a node with its parent, whatever its place in the table", () => {
    const moved = { tree: node("ND-03", { parent: "ND-04" }) }

    expect(levels(moved)["ND-03"]).toBe("L2")
    expect(outline(moved)[1]).toContain("SUB-FRM-100")
    expect(outline(moved)[2]).toContain("SUB-PLR-200")
    expect(outline(moved)[3]).toContain("IGA-CP-FRM-001/002")
    expect(
      outline({
        tree: { ...tree, nodes: tableOf(tree, "nodes").toReversed() },
      })[1]
    ).toContain("SUB-COL-700")
  })

  it("leaves out a node with no level", () => {
    expect(outline({ tree: node("ND-02", { parent: "ND-03" }) })).toHaveLength(
      13
    )
  })
})

describe("G-5.5, the assembly tree", () => {
  it("passes on the sheet's 15 nodes, one bearing in two of them", () => {
    expect(run("G-5.5")).toEqual({
      found: "15 of 15 nodes, 18 of 18 parts",
    })
    expect(totals(ASSY_TREE)).toMatchObject({
      nodeCount: "15",
      matchingCount: "15 of 15",
      lockedCount: "15 of 15",
      partsInTree: "18 of 18",
    })
  })

  it.each([
    ["ND-04", { quantity: null }, "Not complete: ND-04."],
    ["ND-04", { partNumber: "" }, "Not complete: ND-04."],
    ["ND-04", { description: "" }, "Not complete: ND-04, ND-05."],
    ["ND-05", { synced: "No" }, "Not matching: ND-05."],
    ["ND-06", { locked: "No" }, "Not locked: ND-06."],
    ["ND-13", { parts: "BOM-12" }, "In no node: BOM-13."],
    [
      "ND-03",
      { parts: "BOM-01, BOM-02, BOM-17, BOM-99" },
      "Not complete: ND-03.",
    ],
  ])("with %s on %j says so", (id, cells, problem) => {
    expect(run("G-5.5", { tree: node(id, cells) }).problem).toBe(problem)
  })

  it("says too few nodes first", () => {
    expect(
      run("G-5.5", { tree: without(tree, "nodes", "ND-15") }).problem
    ).toMatch(/^14 of 15 nodes\. Not complete: ND-14\. In no node: BOM-14, /)
  })

  it("counts no node on a tree nobody has written in, and one as soon as it is", () => {
    const empty = { synced: "No", locked: "No" }
    const nodes = Array.from({ length: 15 }, () => empty)

    expect(totals(ASSY_TREE, { tree: { nodes } })).toMatchObject({
      nodeCount: "0",
      matchingCount: "0 of 0",
      lockedCount: "0 of 0",
    })
    expect(
      totals(ASSY_TREE, {
        tree: { nodes: [{ ...empty, description: "Peeler" }, ...nodes] },
      })
    ).toMatchObject({ nodeCount: "1", matchingCount: "0 of 1" })
  })

  it("says how many match, are locked, and which parts are held", () => {
    const less = node(
      "ND-13",
      { parts: "BOM-12" },
      node("ND-05", { synced: "No" }, node("ND-06", { locked: "No" }))
    )

    expect(totals(ASSY_TREE, { tree: less })).toMatchObject({
      matchingCount: "14 of 15",
      lockedCount: "14 of 15",
      partsInTree: "17 of 18",
    })
  })
})

describe("what is wrong in a cell", () => {
  it("is nothing in the sheet's sample", () => {
    expect(wrongParts({})).toEqual([])
    expect(wrongNodes({})).toEqual([])
  })

  it.each([
    [{ quantity: 1.5 }, "quantity", WHOLE_NUMBER],
    [{ quantity: 0 }, "quantity", ABOVE_ZERO],
    [{ unitMass: 0 }, "unitMass", ABOVE_ZERO],
    [{ unitCost: -5 }, "unitCost", ABOVE_ZERO],
  ])("of a part with %j", (cells, column, message) => {
    expect(wrongParts({ bom: part("BOM-03", cells) })).toEqual([
      ["BOM-03", column, message],
    ])
  })

  it.each([
    ["ND-03", { quantity: 1.5 }, "quantity", WHOLE_NUMBER],
    ["ND-03", { quantity: -1 }, "quantity", ABOVE_ZERO],
    ["ND-04", { parent: "-" }, "parent", SECOND_ROOT],
    ["ND-01", { parent: "" }, "parent", NEED_ROOT],
    ["ND-03", { parts: "" }, "parts", NEED_PART_OR_CHILD],
  ])("of node %s with %j", (id, cells, column, message) => {
    expect(wrongNodes({ tree: node(id, cells) })).toEqual([
      [id, column, message],
    ])
  })

  it("asks for the whole machine first when the first node is in a circle", () => {
    expect(wrongNodes({ tree: node("ND-01", { parent: "ND-02" }) })).toEqual([
      ["ND-01", "parent", NEED_ROOT],
      ["ND-02", "parent", IN_CYCLE],
    ])
  })

  const typed = (toolId: string, values: JsonObject) =>
    typedProblems(
      toolId,
      values,
      registeredTools.find(({ id }) => id === toolId)!,
      workOf({
        bom: toolId === MASTER_BOM ? values : bom,
        tree: toolId === ASSY_TREE ? values : tree,
      })
    )

  it("marks both rows with one part number, node number or hotspot", () => {
    const twice = [
      typed(MASTER_BOM, part("BOM-02", { partNumber: "IGA-CP-FRM-001" })),
      typed(ASSY_TREE, node("ND-02", { partNumber: "IGA-CP-000" })),
      typed(MASTER_BOM, change("OPT-02", { hotspot: "OPT-01" })),
    ]

    for (const found of twice) {
      const same = found.filter(({ message }) => message.includes("the same "))

      expect(same.map(({ row }) => row)).toEqual([0, 1])
    }
  })

  it("keeps quiet about new screens nobody has written in", () => {
    const rows = (count: number, row: JsonObject) =>
      Array.from({ length: count }, () => row)

    expect(typed(MASTER_BOM, { parts: rows(18, { level: "L2" }) })).toEqual([])
    expect(
      typed(ASSY_TREE, { nodes: rows(15, { synced: "No", locked: "No" }) })
    ).toEqual([])
  })

  it("asks for at least 18 parts and 15 nodes", () => {
    expect(typed(MASTER_BOM, without(bom, "parts", "BOM-18"))).toContainEqual({
      field: "parts",
      message: "Add at least 18 rows.",
    })
    expect(typed(ASSY_TREE, without(tree, "nodes", "ND-15"))).toContainEqual({
      field: "nodes",
      message: "Add at least 15 rows.",
    })
  })
})

describe("the definitions", () => {
  it("open on 18 parts, no change and 15 nodes, and ask before removing", () => {
    const table = (tool: typeof masterBom, key: string) =>
      tool.fields.find((field) => field.key === key)

    expect(table(masterBom, "parts")).toMatchObject({
      startsWithRow: 18,
      confirmRemove: true,
    })
    expect(table(masterBom, "changes")).toMatchObject({ confirmRemove: true })
    expect(table(masterBom, "changes")).not.toHaveProperty("startsWithRow")
    expect(table(assyTree, "nodes")).toMatchObject({
      startsWithRow: 15,
      confirmRemove: true,
      movableRows: true,
    })
  })

  it("read Master BOM on the tree, and pick IDs that exist", () => {
    expect(screensRead(ASSY_TREE)).toEqual([MASTER_BOM])
    expect(brokenIdPicks(registeredTools)).toEqual([])
  })
})
