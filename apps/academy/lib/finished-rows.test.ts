import type { JsonObject } from "@imhogen/engine/db/schema"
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
})
