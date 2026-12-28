import { listTools } from "@imhogen/engine/tools/registry"
import { describe, expect, it } from "vitest"

import { studentRoles } from "@/db/schema"

import { leadersOf, leadingRoles } from "./leading-roles"
import { isPhaseWorkbook } from "./phase-signers"
import { toolIdOf } from "./tool-id"
import "./tools"

describe("the leading roles", () => {
  it("are of workbooks that exist and of student roles", () => {
    for (const [workbook, screens] of Object.entries(leadingRoles)) {
      expect(isPhaseWorkbook(workbook), workbook).toBe(true)

      for (const [number, roles] of Object.entries(screens)) {
        expect(studentRoles, `${workbook} ${number}`).toEqual(
          expect.arrayContaining([...roles])
        )
      }
    }
  })

  it("name only real screens of a built workbook", () => {
    const built = [
      "02A",
      "02B",
      "02C",
      "03A",
      "03B",
      "03C",
      "03H",
      "04A",
      "04B",
      "04C",
    ] as const

    const ids = listTools().map(({ id }) => id)

    for (const workbook of built) {
      const named = Object.keys(leadingRoles[workbook]!).map((number) =>
        toolIdOf(workbook, number)
      )

      expect(ids.filter((id) => id.startsWith(`${workbook}-`))).toEqual(
        expect.arrayContaining(named)
      )
    }
  })

  it("are found by the screen, a chapter's by its owners", () => {
    expect(leadersOf("02A", "02A-P1.6")).toEqual(["PL", "DE"])
    expect(leadersOf("02B", "02B-P4.4-4.5")).toEqual(["DE", "CA"])
    expect(leadersOf("02G", "02G-CH-03")).toEqual(["PL", "DE"])
    expect(leadersOf("04E", "04E-P5.4")).toEqual(["AN"])
    expect(leadersOf("04F", "04F-P6.4")).toEqual(["TE"])
    // One nobody in particular leads.
    expect(leadersOf("04F", "04F-P6.9")).toEqual([])
  })
})
