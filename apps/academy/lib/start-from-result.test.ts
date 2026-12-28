import type { JsonObject } from "@imhogen/engine/db/schema"
import { validateRecord } from "@imhogen/engine/records/validate"
import { describe, expect, it } from "vitest"

import type { CarriedResult } from "@/lib/carried-result"
import { tableOf } from "@/lib/gate"
import { routes } from "@/lib/project-routes"
import { specificationTotals } from "@/lib/spec-totals"
import {
  DESIGN_BRIEF,
  EQUIPMENT_DATASHEETS,
  EQUIPMENT_SCHEDULE,
  LIFE_PHASE_REQS,
  MASTER_SPEC,
  SYSTEM_REQS,
} from "@/lib/tool-id"
import { sampleDatasheets, sampleSchedule } from "@/scripts/db/seed-equipment"
import { results as equipmentResults } from "@/workbooks/03D/results"

import { startFromResult } from "./start-from-result"

const CODE = "IGA-2026-016"

const results = equipmentResults({
  project: "Gari Processing Line",
  phase: routes["AC-PR-B"].phases.find(({ workbook }) => workbook === "03D")!,
  records: {
    [EQUIPMENT_DATASHEETS]: sampleDatasheets,
    [EQUIPMENT_SCHEDULE]: {
      equipment: tableOf(sampleSchedule, "equipment").map((row, index) => ({
        id: `EQ-${String(index + 1).padStart(2, "0")}`,
        ...row,
      })),
    },
  },
})

const carried = (id: string) => results.find((result) => result.id === id)!

const startOf = (result: CarriedResult, toolId: string): JsonObject =>
  startFromResult(toolId, result, CODE)

const requirementsOf = (result: CarriedResult) =>
  tableOf(startOf(result, SYSTEM_REQS), "requirements")

const specificationsOf = (result: CarriedResult) =>
  tableOf(startOf(result, MASTER_SPEC), "specifications")

const peeler = carried("EQ-02")

describe("what the screens of 02A start with from a result", () => {
  it("is the background on the design brief, and every status on Draft", () => {
    expect(startOf(peeler, DESIGN_BRIEF)).toEqual({
      backgroundContext: peeler.background,
      problemStatementStatus: "Draft",
      backgroundContextStatus: "Draft",
      currentSolutionsStatus: "Draft",
      gapIdentifiedStatus: "Draft",
      primaryObjectiveStatus: "Draft",
      secondaryObjectivesStatus: "Draft",
      successCriteriaStatus: "Draft",
    })
  })

  it("is one system requirement for each carried one, then empty rows up to twelve", () => {
    const rows = requirementsOf(peeler)

    expect(rows).toHaveLength(12)
    expect(rows[0]).toEqual({
      statement: "Meet the design duty: 1,150 kg/hr; <2% peel residue.",
      priority: "F",
      rationale: "From IGA-2026-016, EQ-02",
      status: "Draft",
    })
    expect(rows.slice(0, 6).map(({ statement }) => statement)).toEqual(
      peeler.requirements.map(({ statement }) => statement)
    )
    expect(rows.slice(6)).toEqual(
      Array.from({ length: 6 }, () => ({ status: "Draft" }))
    )
  })

  it("is one specification for each target, then empty rows up to eighteen", () => {
    const rows = specificationsOf(peeler)

    expect(rows).toHaveLength(18)
    expect(rows[0]).toEqual({
      property: "Pr6 Mfg/Assy",
      parameter: "Maximum machine length",
      priority: "F",
      comparison: "At most",
      target: 1800,
      unit: "mm",
    })
    // In words, and with no unit in the source.
    expect(rows[5]).toEqual({
      property: "Pr5 Safety/Reg",
      parameter: "Material",
      priority: "F",
      comparison: "Is",
      targetText: "AISI 304 SS",
    })
    expect(rows.slice(6)).toEqual(Array.from({ length: 12 }, () => ({})))
  })

  it("leaves every specification with a gap, as nothing carried is checked", () => {
    expect(specificationTotals(startOf(peeler, MASTER_SPEC))).toMatchObject({
      gapCount: "18",
    })
  })

  it("has no motor draw for EQ-07", () => {
    const rows = specificationsOf(carried("EQ-07"))

    expect(rows).toHaveLength(18)
    expect(rows.map(({ parameter }) => parameter)).not.toContain(
      "Maximum motor draw"
    )
    expect(rows.filter(({ parameter }) => parameter)).toHaveLength(5)
    expect(
      requirementsOf(carried("EQ-07")).filter(({ statement }) => statement)
    ).toHaveLength(5)
  })

  it("keeps every requirement and target when there are more than the least", () => {
    const many = {
      ...peeler,
      requirements: Array.from({ length: 15 }, (_, index) => ({
        statement: `Requirement ${index + 1}.`,
        priority: "S" as const,
      })),
      targets: Array.from({ length: 20 }, () => peeler.targets[0]!),
    }

    const rows = requirementsOf(many)

    expect(rows).toHaveLength(15)
    expect(rows[14]).toMatchObject({ statement: "Requirement 15." })
    expect(specificationsOf(many)).toHaveLength(20)
  })

  it("is nothing on any other screen", () => {
    expect(startOf(peeler, LIFE_PHASE_REQS)).toEqual({})
  })

  it.each([DESIGN_BRIEF, SYSTEM_REQS, MASTER_SPEC])(
    "can be saved as it is on %s",
    (toolId) => {
      expect(
        validateRecord(toolId, startOf(peeler, toolId), { forSubmit: false })
      ).toMatchObject({ ok: true })
    }
  )
})
