import type { JsonObject } from "@imhogen/engine/db/schema"
import { describe, expect, it } from "vitest"

import { ABOVE_ZERO } from "@/lib/calculations"
import {
  estimateWithin,
  overText,
  varianceOf,
  withinText,
} from "@/lib/closing-hours"
import { customMachinesOf, type CustomMachine } from "@/lib/custom-machines"
import {
  tableOf,
  type ApprovedPhaseWork,
  type LastPhaseApproved,
} from "@/lib/gate"
import { approvedWorkShown, liveValues, type Around } from "@/lib/live-values"
import { startingLimits } from "@/lib/project-limits"
import { routes } from "@/lib/project-routes"
import { VAULT_LOCK } from "@/lib/tool-id"
import "@/lib/tools"
import { typedProblems } from "@/lib/typed-problems"
import {
  hoursLogged,
  passingVaultAnswers,
  vaultChecklistOf,
  vaultTotals,
} from "@/lib/vault-lock"
import { sampleEffort } from "@/scripts/db/line-closing-answers"
import { vaultLock } from "@/workbooks/03H/vault-lock"

const workOf = (
  track: "AC-PR-A" | "AC-PR-B",
  isFinished = false
): LastPhaseApproved => ({
  phases: routes[track].phases
    .slice(0, -1)
    .map(({ workbook, name, gate }): ApprovedPhaseWork => ({
      workbook,
      name,
      gate,
      version: 1,
      state: "approved",
      isThesisOnly: false,
      hasOpenMark: false,
    })),
  records: {},
  isFinished,
})

const newLine = workOf("AC-PR-B")

const existingLine = workOf("AC-PR-A")

const peeler: CustomMachine = {
  machine: "EQ-02",
  name: "Abrasive Drum Peeler",
  from: "P4",
  status: "Waiting list",
  project: "-",
}

// The places of the rows.
const P1 = 1

const P6 = 6

const withRow = (
  index: number,
  cells: JsonObject,
  values: JsonObject = sampleEffort
): JsonObject => ({
  hours: tableOf(values, "hours").map((row, at) =>
    at === index ? { ...row, ...cells } : row
  ),
})

const around = (
  approvedWork: LastPhaseApproved | undefined,
  customMachines: readonly CustomMachine[] = []
): Around => ({
  records: {},
  limits: startingLimits,
  approvedWork,
  customMachines,
})

const shown = (
  values: JsonObject,
  work: LastPhaseApproved | undefined = newLine,
  machines?: readonly CustomMachine[]
) => liveValues(VAULT_LOCK, values, around(work, machines))!

const checked = (
  values: JsonObject | undefined,
  approvedWork: LastPhaseApproved | undefined = newLine
) =>
  hoursLogged.run({
    records: { [VAULT_LOCK]: values },
    limits: startingLimits,
    approvedWork,
  })

describe("the closing checklist", () => {
  const waits = "At final approval"

  it("waits for the final approval, but for the machines and the templates", () => {
    expect(vaultChecklistOf([peeler], false)).toEqual([
      waits,
      waits,
      "Done",
      "Optional",
      waits,
      waits,
    ])
    expect(vaultChecklistOf([], false)[2]).toBe("Not needed")
  })

  it("is Done five times and Optional once after it", () => {
    expect(vaultChecklistOf([peeler], true)).toEqual([
      "Done",
      "Done",
      "Done",
      "Optional",
      "Done",
      "Done",
    ])
    expect(vaultChecklistOf([], true)[2]).toBe("Not needed")
  })

  it("follows the project and its machines on the screen", () => {
    const statuses = (
      work: LastPhaseApproved,
      machines: readonly CustomMachine[]
    ) =>
      tableOf(shown({}, work, machines), "checklist").map(
        ({ status }) => status
      )

    expect(statuses(newLine, [peeler])).toEqual(
      vaultChecklistOf([peeler], false)
    )
    expect(statuses(workOf("AC-PR-B", true), [])).toEqual(
      vaultChecklistOf([], true)
    )
  })
})

describe("the custom machines", () => {
  it("are shown as the server gives them, and are none without it", () => {
    expect(shown({}, newLine, [peeler]).customMachines).toEqual([peeler])
    expect(liveValues(VAULT_LOCK, {})!.customMachines).toEqual([])
    expect(customMachinesOf([])).toEqual([])
  })

  it("end no signature when one is started, and nor does the checklist", () => {
    const signed = (machines: readonly CustomMachine[], isFinished: boolean) =>
      approvedWorkShown(
        VAULT_LOCK,
        sampleEffort,
        around(workOf("AC-PR-B", isFinished), machines)
      )

    expect(signed([peeler], false)).toEqual(signed([], true))
    expect(signed([peeler], false)).toHaveProperty("estimatedHours", "101")
  })
})

describe("the variance", () => {
  it.each([
    [10, 9.5, "-0.5", "-5.0%"],
    [19, 20.5, "+1.5", "+7.9%"],
    [17, 16.5, "-0.5", "-2.9%"],
    [19, 18, "-1", "-5.3%"],
    [19, 19.5, "+0.5", "+2.6%"],
    [17, 15.5, "-1.5", "-8.8%"],
    [101, 99.5, "-1.5", "-1.5%"],
    [10, undefined, "-", "-"],
    [undefined, 10, "-", "-"],
    [10.1, 10.35, "+0.25", "+2.5%"],
    [10, 10, "0", "0%"],
  ])("of %s and %s is %s and %s", (estimated, actual, hours, percent) => {
    expect(varianceOf({ estimated, actual })).toEqual({
      variance: hours,
      variancePercent: percent,
    })
  })

  it("stands in the rows that are needed, and is - in the others", () => {
    const rows = tableOf(shown(sampleEffort), "hours")

    expect(
      rows.map(({ needed, variance, variancePercent }) => [
        needed,
        variance,
        variancePercent,
      ])
    ).toEqual([
      ["Yes", "-0.5", "-5.0%"],
      ["Not needed", "-", "-"],
      ["Not needed", "-", "-"],
      ["Yes", "+1.5", "+7.9%"],
      ["Yes", "-0.5", "-2.9%"],
      ["Yes", "-1", "-5.3%"],
      ["Yes", "+0.5", "+2.6%"],
      ["Yes", "-1.5", "-8.8%"],
    ])
  })

  it("needs P1, P2 and P6 of an existing line, and not P3 to P5", () => {
    expect(
      tableOf(shown({}, existingLine), "hours").map(({ needed }) => needed)
    ).toEqual([
      "Yes",
      "Yes",
      "Yes",
      "Not needed",
      "Not needed",
      "Not needed",
      "Yes",
      "Yes",
    ])
  })
})

describe("the estimate", () => {
  it.each([
    [101, 99.5, "Within 10%"],
    [100, 110, "Within 10%"],
    [100, 110.1, "Over 10%: review the effort"],
    [100, 90, "Within 10%"],
    [100, 89, "Over 10%: review the effort"],
    // Whose difference is a little more than 10% as a computer adds it.
    [0.1, 0.11, "Within 10%"],
  ])("of %s against %s says %s", (estimated, actual, says) => {
    expect(estimateWithin({ estimated, actual }, 10)).toBe(says)
    expect([withinText(10), overText(10)]).toContain(says)
  })
})

describe("the totals", () => {
  const whole = {
    estimatedHours: "101",
    actualHours: "99.5",
    varianceHours: "-1.5 h",
    variancePercent: "-1.5%",
    estimate: "Within 10%",
  }

  it("are those of the sheet", () => {
    expect(vaultTotals(sampleEffort, newLine)).toEqual(whole)
    expect(shown(sampleEffort)).toMatchObject(whole)
  })

  it("leave out a row that is not needed, whatever it holds", () => {
    expect(
      vaultTotals(withRow(P1, { estimated: 50, actual: 90 }), newLine)
    ).toEqual(whole)
  })

  it("compare only once every needed row has both numbers", () => {
    expect(vaultTotals(withRow(P6, { actual: null }), newLine)).toEqual({
      estimatedHours: "101",
      actualHours: "80",
      varianceHours: "-",
      variancePercent: "-",
      estimate: "-",
    })
    expect(vaultTotals({}, newLine)).toEqual({
      estimatedHours: "",
      actualHours: "",
      varianceHours: "-",
      variancePercent: "-",
      estimate: "-",
    })
  })

  it("show two decimals at most", () => {
    expect(
      vaultTotals(withRow(P6, { actual: 19.128 }), newLine).actualHours
    ).toBe("99.13")
  })

  it("say when the effort needs a look, which stops nothing", () => {
    const values = withRow(P6, { actual: 40 })

    expect(vaultTotals(values, newLine).estimate).toBe(
      "Over 10%: review the effort"
    )
    expect(
      typedProblems(VAULT_LOCK, values, vaultLock, around(newLine))
    ).toEqual([])
    expect(checked(values)).toEqual({ found: "6 of 6" })
  })
})

describe("G-8.3", () => {
  it("counts the rows the route needs", () => {
    expect(checked(sampleEffort)).toEqual({ found: "6 of 6" })
    expect(checked(passingVaultAnswers(existingLine), existingLine)).toEqual({
      found: "5 of 5",
    })
  })

  it.each([
    ["finding", " "],
    ["estimated", null],
    ["actual", 0],
    ["rating", ""],
    ["rating", "Fine"],
  ])("names the phase whose %s is %j", (column, value) => {
    expect(checked(withRow(P6, { [column]: value }))).toEqual({
      found: "5 of 6",
      problem: "Not complete: P6.",
    })
  })

  it("names five at most of a screen nobody started", () => {
    expect(checked(undefined)).toEqual({
      found: "0 of 6",
      problem: "Not complete: Project setup, P3, P4, P5, P6 and 1 more.",
    })
    expect(checked({}, existingLine)).toEqual({
      found: "0 of 5",
      problem: "Not complete: Project setup, P1, P2, P6, P7 and P8.",
    })
  })

  it("needs every row while nobody knows the route", () => {
    // Without the fallback of `checked`.
    expect(hoursLogged.run({ records: {}, limits: startingLimits }).found).toBe(
      "0 of 8"
    )
  })
})

describe("wrong answers", () => {
  const messages = (values: JsonObject, work = newLine) =>
    typedProblems(VAULT_LOCK, values, vaultLock, around(work)).map(
      ({ field, row, column, message }) => [field, row, column, message]
    )

  it("are hours not above 0, under their cell until corrected", () => {
    expect(messages(withRow(P6, { estimated: 0, actual: -1 }))).toEqual([
      ["hours", P6, "estimated", ABOVE_ZERO],
      ["hours", P6, "actual", ABOVE_ZERO],
    ])
    expect(ABOVE_ZERO).toBe("Enter a number above 0.")
    expect(messages(withRow(P6, { estimated: 0.5 }))).toEqual([])
  })

  it("are none in a row that is not needed", () => {
    expect(messages(withRow(P1, { estimated: 0 }))).toEqual([])
    expect(messages(withRow(P1, { estimated: 0 }), existingLine)).toHaveLength(
      1
    )
  })
})
