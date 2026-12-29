import { withGivenIds } from "@imhogen/engine/records/kept-ids"
import { validateRecord } from "@imhogen/engine/records/validate"
import { describe, expect, it } from "vitest"

import "@/lib/tools"
import { drySolidsText } from "@/lib/design-basis"
import { tableOf } from "@/lib/gate"
import { routes } from "@/lib/project-routes"
import {
  DESIGN_BASIS,
  DESIGN_BRIEF,
  MASTER_SPEC,
  RESEARCH_VAULT,
  SYSTEM_REQS,
} from "@/lib/tool-id"
import { sampleResearchVault } from "@/scripts/db/research-closing-answers"
import { results } from "@/workbooks/04H/results"

import { startFromResult } from "./start-from-result"

const CODE = "IGA-2026-460"

const found = results({
  project: "Flash Dryer Research",
  phase: routes["AC-RD"].phases.at(-1)!,
  records: {
    [RESEARCH_VAULT]: withGivenIds(
      RESEARCH_VAULT,
      undefined,
      sampleResearchVault
    ),
  },
})

const carried = (id: string) => found.find((result) => result.id === id)!

const auger = carried("HND-01")

const line = carried("HND-02")

const start = startFromResult(DESIGN_BASIS, line, CODE)

const FROM = "From IGA-2026-460, HND-02"

describe("what a new line starts with from research", () => {
  it("is each of the six parameters at its fixed row, with where it is from", () => {
    const rows = tableOf(start, "designBasis")

    expect(
      rows.map(({ id, value, standard, lock }) => [id, value, standard, lock])
    ).toEqual([
      ["PDB-01", 1000, FROM, "Pending"],
      ["PDB-02", 42, FROM, "Pending"],
      ["PDB-03", 12, FROM, "Pending"],
      ["PDB-04", undefined, undefined, "Pending"],
      ["PDB-05", undefined, undefined, "Pending"],
      ["PDB-06", undefined, undefined, "Pending"],
    ])
    expect(drySolidsText(start)).toBe("580 kg/hr")
  })

  it("is every other number as a parameter of the team's own, and never a text", () => {
    expect(tableOf(start, "otherParameters")).toEqual([
      {
        parameter: "Drying Air Temperature",
        value: 140,
        unit: "°C",
        standard: FROM,
        lock: "Pending",
      },
      {
        parameter: "Specific Energy Consumption",
        value: 3.85,
        unit: "MJ/kg",
        standard: FROM,
        lock: "Pending",
      },
    ])
  })

  it("can be saved as it is", () => {
    expect(validateRecord(DESIGN_BASIS, start, { forSubmit: false }).ok).toBe(
      true
    )
  })
})

describe("what a product design starts with from research", () => {
  it("is the background, the open point and the targets", () => {
    expect(startFromResult(DESIGN_BRIEF, auger, CODE)).toMatchObject({
      backgroundContext: auger.background,
    })
    expect(
      tableOf(startFromResult(SYSTEM_REQS, auger, CODE), "requirements")[0]
    ).toMatchObject({
      statement: "Sanitary industrial auger that does not bridge at full size",
      priority: "F",
      rationale: "From IGA-2026-460, HND-01",
    })
    expect(
      tableOf(startFromResult(MASTER_SPEC, auger, CODE), "specifications")
        .slice(0, 3)
        .map(({ parameter, comparison, target, unit }) => [
          parameter,
          comparison,
          target,
          unit,
        ])
    ).toEqual([
      ["Throughput", "At least", 1000, "kg/hr"],
      ["Factor of safety", "At least", 2, "ratio"],
      [undefined, undefined, undefined, undefined],
    ])
  })
})
