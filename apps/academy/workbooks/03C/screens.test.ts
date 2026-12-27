import type { JsonObject } from "@imhogen/engine/db/schema"
import { withGivenIds } from "@imhogen/engine/records/kept-ids"
import { validateRecord } from "@imhogen/engine/records/validate"
import { getTool } from "@imhogen/engine/tools/registry"
import { afterEach, describe, expect, it, vi } from "vitest"
import { z } from "zod"

import "@/lib/tools"

import { startingLimits } from "@/lib/project-limits"
import { DESIGN_BASIS } from "@/lib/tool-id"
import { typedProblems } from "@/lib/typed-problems"
import { sampleDesignBasis } from "@/scripts/db/seed-design-basis"

import { basisLocked, gate, unitsOnDiagram } from "./gate"

const rowsOf = z.array(z.record(z.string(), z.json()))

const FILE = "file:00000000-0000-4000-8000-000000000001"

const sample: JsonObject = {
  ...sampleDesignBasis,
  flowDiagram: { scene: FILE, image: FILE },
}

// As it is saved, with the IDs the app gives.
const saved = withGivenIds(DESIGN_BASIS, undefined, sample)

const problems = (payload: JsonObject, forSubmit = true) => {
  const checked = validateRecord(DESIGN_BASIS, payload, { forSubmit })

  return checked.ok ? [] : checked.errors
}

const withRows = (
  payload: JsonObject,
  table: string,
  change: (rows: JsonObject[]) => JsonObject[]
): JsonObject => ({ ...payload, [table]: change(rowsOf.parse(payload[table])) })

const withRow = (table: string, id: string, change: JsonObject) =>
  withRows(saved, table, (rows) =>
    rows.map((row) => (row.id === id ? { ...row, ...change } : row))
  )

const without = (values: JsonObject, left: string): JsonObject =>
  Object.fromEntries(Object.entries(values).filter(([key]) => key !== left))

const tables = getTool(DESIGN_BASIS)!.fields.flatMap((field) =>
  field.type === "table" ? field : []
)

const idsOf = (payload: JsonObject, table: string) =>
  rowsOf.parse(payload[table]).map(({ id }) => id)

describe("P3.1 Design Basis & BFD", () => {
  it("takes the sheet's sample as complete, and needs its canvas", () => {
    expect(problems(sample)).toEqual([])
    expect(problems(without(sample, "flowDiagram"))).toEqual([
      expect.objectContaining({ field: "flowDiagram" }),
    ])
    // A draft may be saved without it.
    expect(problems(without(sample, "flowDiagram"), false)).toEqual([])
  })

  it("needs every typed cell but the notes", () => {
    for (const table of tables) {
      for (const { key, numbered } of table.columns) {
        if (numbered || table.fixedRows?.[0]?.[key]) {
          continue
        }

        const emptied = withRows(sample, table.key, (rows) =>
          rows.with(0, without(rows[0]!, key))
        )

        expect(problems(emptied), `${table.key} ${key}`).toEqual(
          key === "note"
            ? []
            : [
                expect.objectContaining({
                  field: table.key,
                  row: 0,
                  column: key,
                }),
              ]
        )
        expect(problems(emptied, false)).toEqual([])
      }
    }
  })

  it("may have no other parameters, and needs five units", () => {
    expect(problems({ ...sample, otherParameters: [] })).toEqual([])

    const four = withRows(sample, "unitOperations", (rows) => rows.slice(0, 4))
    const short = { field: "unitOperations", message: "Add at least 5 rows." }

    expect(problems(four)).toEqual([short])
    expect(
      typedProblems(DESIGN_BASIS, four, getTool(DESIGN_BASIS)!)
    ).toContainEqual(short)
  })

  it("says a number out of its range under its cell, and still saves the draft", () => {
    const wrong = withRow("designBasis", "PDB-02", { value: 100 })

    expect(typedProblems(DESIGN_BASIS, wrong, getTool(DESIGN_BASIS)!)).toEqual([
      {
        field: "designBasis",
        row: 1,
        column: "value",
        message: "Enter 0 or more, and less than 100.",
      },
    ])
    expect(
      problems(
        withRows(sample, "designBasis", (rows) =>
          rows.with(1, { ...rows[1], value: 100 })
        ),
        false
      )
    ).toEqual([])
  })

  it("keeps its six fixed rows, with no other row and no other text", () => {
    expect(
      problems(
        withRows(sample, "designBasis", (rows) => [...rows, rows[0]!]),
        false
      )
    ).not.toEqual([])

    for (const key of ["id", "parameter", "unit"]) {
      expect(
        problems(
          withRows(sample, "designBasis", (rows) =>
            rows.with(0, { ...rows[0], [key]: "Other" })
          ),
          false
        ),
        key
      ).not.toEqual([])
    }
  })

  it("gives OPB-03 to a parameter that is added, and keeps the ID of a moved unit", () => {
    const added = withGivenIds(
      DESIGN_BASIS,
      saved,
      withRows(saved, "otherParameters", (rows) => [
        ...rows.filter(({ id }) => id !== "OPB-01"),
        { parameter: "Product rate" },
      ])
    )

    expect(idsOf(added, "otherParameters")).toEqual(["OPB-02", "OPB-03"])

    const moved = withGivenIds(
      DESIGN_BASIS,
      saved,
      withRows(saved, "unitOperations", ([one, two, three, ...rest]) => [
        one!,
        three!,
        two!,
        ...rest,
      ])
    )

    expect(idsOf(moved, "unitOperations")).toEqual([
      "UOP-01",
      "UOP-03",
      "UOP-02",
      "UOP-04",
      "UOP-05",
    ])
  })

  it("offers the students and the kinds of machine by their full names, and stores the sheet's words", () => {
    const column = (table: string, key: string) =>
      tables
        .find((each) => each.key === table)!
        .columns.find((each) => each.key === key)

    for (const table of ["designBasis", "otherParameters"]) {
      expect(column(table, "verifiedBy")).toMatchObject({
        options: ["PL", "DE", "AN", "CA", "TE"],
        optionNames: { PL: "PL Project Lead" },
      })
      expect(column(table, "lock")).toMatchObject({
        options: ["Locked", "Pending"],
        startsAs: "Pending",
      })
    }

    expect(column("unitOperations", "sourcing")).toMatchObject({
      options: ["OEM / COTS", "Custom (AC-PD)"],
      optionNames: {
        "OEM / COTS": "Bought ready-made (OEM / COTS)",
        "Custom (AC-PD)": "Custom machine (AC-PD)",
      },
    })
    expect(column("unitOperations", "tagged")).toMatchObject({
      options: ["Yes", "No"],
      startsAs: "No",
    })
  })
})

describe("the checks of PG-3", () => {
  const run = (check: typeof basisLocked, payload?: JsonObject) =>
    check.run({ records: { [DESIGN_BASIS]: payload }, limits: startingLimits })

  it("pass with the sample", () => {
    expect(run(basisLocked, saved)).toEqual({
      found: "8 of 8 locked, dry solids in 320 kg/hr",
    })
    expect(run(unitsOnDiagram, saved)).toEqual({
      found: "5 of 5 tagged, 2 custom",
    })
  })

  it("CHK-01 names what is not locked, then what is not complete", () => {
    const pending = withRows(
      withRow("designBasis", "PDB-03", { lock: "Pending" }),
      "otherParameters",
      ([first, ...rest]) => [{ ...first, lock: "Pending" }, ...rest]
    )

    expect(run(basisLocked, pending)).toEqual({
      found: "6 of 8 locked, dry solids in 320 kg/hr",
      problem: "Not locked: PDB-03, OPB-01.",
    })
    expect(
      run(basisLocked, withRow("designBasis", "PDB-02", { value: null }))
    ).toEqual({
      found: "7 of 8 locked, dry solids in -",
      problem: "Not complete: PDB-02.",
    })
    expect(
      run(
        basisLocked,
        withRows(pending, "designBasis", (rows) =>
          rows.with(1, { ...rows[1], value: 100 })
        )
      ).problem
    ).toBe("Not locked: PDB-03, OPB-01. Not complete: PDB-02.")
  })

  it("CHK-01 passes with only the six fixed rows", () => {
    expect(run(basisLocked, { ...saved, otherParameters: [] })).toEqual({
      found: "6 of 6 locked, dry solids in 320 kg/hr",
    })
  })

  it("names five at most, then how many more", () => {
    const none = withRows(
      withRows(saved, "designBasis", (rows) =>
        rows.map((row) => ({ ...row, lock: "Pending" }))
      ),
      "otherParameters",
      (rows) => rows.map((row) => ({ ...row, lock: "Pending" }))
    )

    expect(run(basisLocked, none).problem).toBe(
      "Not locked: PDB-01, PDB-02, PDB-03, PDB-04, PDB-05 and 3 more."
    )
  })

  it("CHK-02 names what is not on the diagram, what is not complete, and says how many are missing", () => {
    expect(
      run(unitsOnDiagram, withRow("unitOperations", "UOP-04", { tagged: "No" }))
    ).toEqual({
      found: "4 of 5 tagged, 2 custom",
      problem: "Not on the diagram: UOP-04.",
    })
    expect(
      run(
        unitsOnDiagram,
        withRow("unitOperations", "UOP-02", { temperature: null })
      )
    ).toEqual({
      found: "4 of 5 tagged, 1 custom",
      problem: "Not complete: UOP-02.",
    })

    const four = (payload: JsonObject) =>
      withRows(payload, "unitOperations", (rows) => rows.slice(0, 4))

    expect(run(unitsOnDiagram, four(saved))).toEqual({
      found: "4 of 4 tagged, 1 custom",
      problem: "Only 4 of 5 unit operations.",
    })
    expect(
      run(
        unitsOnDiagram,
        four(withRow("unitOperations", "UOP-04", { tagged: "No", pressure: 0 }))
      ).problem
    ).toBe(
      "Not on the diagram: UOP-04. Not complete: UOP-04. Only 4 of 5 unit operations."
    )
  })

  it("both fail before anything is saved", () => {
    expect(run(basisLocked).problem).toContain("Not complete: PDB-01")
    expect(run(unitsOnDiagram)).toEqual({
      found: "0 of 0 tagged, 0 custom",
      problem: "Only 0 of 5 unit operations.",
    })
  })

  it("stand beside the release row and what each role signs for", () => {
    expect(gate.checks.map(({ id, check }) => [id, check])).toEqual([
      ["CHK-01", "Design basis locked"],
      ["CHK-02", "Unit operations on the flow diagram"],
      ["CHK-03", "Mass balance closed"],
      ["CHK-04", "Streams match the design basis"],
      ["CHK-05", "Energy balance closed"],
      ["CHK-06", "Heat covers evaporation and losses"],
      ["CHK-07", "Peak case carries the seasonal margin"],
    ])
    expect(gate.releases[0]).toEqual({
      id: "REL-01",
      deliverable: "P3.1 Process Design Basis & BFD/PFD Flowsheet",
      owner: "DE",
    })
    expect(gate.signsFor).toEqual({
      PL: "Release list and calendar",
      DE: "Design basis, BFD/PFD and stream table",
      AN: "Wet/dry basis, energy and seasonal margin",
    })
  })
})

describe("in production", () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.resetModules()
  })

  it.each(["production", "development"] as const)(
    "registers all four screens and seven checks of 03C in %s, with AC-PR-B open",
    async (environment) => {
      vi.resetModules()
      vi.stubEnv("NODE_ENV", environment)

      const { registeredTools } = await import("@/lib/tools")
      const { gateOf } = await import("@/lib/gates")
      const { openTracks } = await import("@/lib/project-routes")

      expect(
        registeredTools
          .filter(({ workbook }) => workbook === "03C")
          .map(({ id }) => id)
      ).toEqual(["03C-P3.1", "03C-P3.2", "03C-P3.3", "03C-P3.4"])
      expect(gateOf("03C").checks).toHaveLength(7)
      expect(gateOf("03C").releases).toHaveLength(4)
      expect(openTracks).toContain("AC-PR-B")
    }
  )
})
