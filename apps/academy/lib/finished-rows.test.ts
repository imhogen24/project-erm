import type { JsonObject } from "@imhogen/engine/db/schema"
import type { TableField } from "@imhogen/engine/tools/define-tool"
import { describe, expect, it } from "vitest"

import { finishedRows } from "@/lib/finished-rows"
import { withUnitOptions } from "@/lib/mass-balance"
import { sampleDesignBasis } from "@/scripts/db/seed-design-basis"
import { streamsTable } from "@/workbooks/03C/mass-balance-tables"
import { designBasisTable } from "@/workbooks/03C/tables"
import { unitOperationsTable } from "@/workbooks/unit-operations"
import { problems } from "@/workbooks/04A/tables"

const p31: JsonObject = {
  ...sampleDesignBasis,
  unitOperations: [
    { id: "UOP-01", name: "100-WSH: Rotary Drum Washer" },
    { id: "UOP-02", name: "200-PEL: Abrasive Drum Peeler" },
  ],
}

describe("finishedRows", () => {
  it("treats a Plant IN stream without From Unit as finished, and an Internal stream without To Unit as unfinished", () => {
    const table = withUnitOptions(streamsTable, p31)

    const payload: JsonObject = {
      streams: [
        {
          id: "S-01",
          name: "Raw Roots",
          boundary: "Plant IN",
          toUnit: "UOP-01",
          role: "Raw material",
          drySolids: 320,
          water: 680,
          temperature: 28,
        },
        {
          id: "S-02",
          name: "Effluent",
          boundary: "Plant OUT",
          fromUnit: "UOP-01",
          role: "Other",
          drySolids: 8,
          water: 1492,
          temperature: 28,
        },
        {
          id: "S-03",
          name: "Missing To",
          boundary: "Internal",
          fromUnit: "UOP-01",
          role: "Other",
          drySolids: 312,
          water: 688,
          temperature: 28,
        },
        {
          id: "S-04",
          name: "Removed Unit",
          boundary: "Internal",
          fromUnit: "UOP-01",
          toUnit: "UOP-99",
          role: "Other",
          drySolids: 312,
          water: 688,
          temperature: 28,
        },
      ],
    }

    expect(finishedRows(table, payload)).toEqual([true, true, false, false])
  })

  it("counts existing screens that use finishedRows the same as before", () => {
    expect(
      finishedRows(designBasisTable, {
        designBasis: [
          {
            id: "PDB-01",
            parameter: "Raw Feed Rate",
            value: 1000,
            unit: "kg/hr",
            standard: "Wet Basis",
            verifiedBy: "DE",
            lock: "Locked",
          },
          {
            id: "PDB-02",
            parameter: "Raw Feed Moisture Content",
            unit: "% WB",
            standard: "Lab",
            verifiedBy: "AN",
            lock: "Pending",
          },
        ],
      })
    ).toEqual([true, false])

    expect(
      finishedRows(unitOperationsTable, {
        unitOperations: [
          {
            id: "UOP-01",
            name: "Washer",
            function: "Wash",
            temperature: 28,
            pressure: 1.01,
            buffer: "Hopper",
            sourcing: "OEM / COTS",
            tagged: "Yes",
          },
          {
            id: "UOP-02",
            name: "Peeler",
            function: "Peel",
            temperature: 28,
            buffer: "Bin",
            sourcing: "Custom (AC-PD)",
            tagged: "Yes",
          },
        ],
      })
    ).toEqual([true, false])

    expect(
      finishedRows(problems.field, {
        problems: [
          {
            id: "PRB-01",
            symptom: "Cassava roots spoil in 48 hours",
            need: "Extend shelf life of harvested cassava",
            solution: "Flash dryer",
            biasRemoved: "Yes",
            evidenceGap: "Moisture loss rate",
            severity: "High",
            status: "Verified",
          },
          {
            id: "PRB-02",
            symptom: "",
            need: "Reduce peel loss",
            solution: "Abrasive peeler",
            biasRemoved: "No",
            evidenceGap: "Peel thickness",
            severity: "Medium",
            status: "Open",
          },
        ],
      })
    ).toEqual([true, false])
  })

  it("accepts picks of another row in the same table (optionsFromKeptRows) while that row is there and named", () => {
    const treeTable: TableField = {
      key: "nodes",
      label: "Nodes",
      type: "table",
      required: true,
      columns: [
        {
          key: "id",
          label: "Node ID",
          type: "text",
          numbered: { prefix: "ND-", digits: 2, keptIn: "lastNode" },
        },
        {
          key: "parent",
          label: "Parent Node",
          type: "select",
          options: ["-"],
          optionsFromKeptRows: { describedBy: "description" },
          required: true,
        },
        {
          key: "description",
          label: "Description",
          type: "text",
          required: true,
        },
      ],
    }

    const payload: JsonObject = {
      nodes: [
        { id: "ND-01", parent: "-", description: "Top Assembly" },
        { id: "ND-02", parent: "ND-01", description: "Frame Sub-Assembly" },
        // Picks a removed node -> unfinished.
        { id: "ND-03", parent: "ND-99", description: "Orphan Node" },
        // Picks itself -> unfinished.
        { id: "ND-04", parent: "ND-04", description: "Self Parent" },
        // Picks a row without a description -> unfinished.
        { id: "ND-05", parent: "ND-06", description: "Under Unnamed" },
        { id: "ND-06", parent: "ND-01", description: "" },
      ],
    }

    expect(finishedRows(treeTable, payload)).toEqual([
      true,
      true,
      false,
      false,
      false,
      false,
    ])
  })

  it("takes an amount as an answer, and no text or empty cell in its place", () => {
    const table: TableField = {
      key: "offers",
      label: "Offers",
      type: "table",
      required: true,
      columns: [
        { key: "price", label: "Price", type: "currency", required: true },
      ],
    }

    expect(
      finishedRows(table, {
        offers: [{ price: 245_000 }, { price: 0 }, { price: "245" }, {}],
      })
    ).toEqual([true, true, false, false])
  })

  it("takes a drawing cell as answered once it holds a drawing", () => {
    const table: TableField = {
      key: "sheets",
      label: "Sheets",
      type: "table",
      required: true,
      columns: [
        { key: "title", label: "Title", type: "text", required: true },
        { key: "drawing", label: "Drawing", type: "drawing", required: true },
      ],
    }

    const file = "file:00000000-0000-4000-8000-000000000001"

    expect(
      finishedRows(table, {
        sheets: [
          { title: "Drawn", drawing: { scene: file, image: file } },
          { title: "Emptied", drawing: null },
          { title: "Never opened" },
          { title: "Half", drawing: { scene: file } },
          { title: "No file", drawing: { scene: "x", image: "y" } },
          { title: "", drawing: { scene: file, image: file } },
        ],
      })
    ).toEqual([true, false, false, false, false, false])
  })
})
