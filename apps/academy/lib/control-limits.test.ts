import type { JsonObject } from "@imhogen/engine/db/schema"
import { withGivenIds } from "@imhogen/engine/records/kept-ids"
import { afterEach, describe, expect, it, vi } from "vitest"

import { controlVariablesOf, interlocksOf } from "@/lib/control-limits"
import { tableOf } from "@/lib/gate"
import { liveValues, problemsIn } from "@/lib/live-values"
import { startingLimits } from "@/lib/project-limits"
import { CONTROL_LIMITS } from "@/lib/tool-id"
import "@/lib/tools"
import { typedProblems } from "@/lib/typed-problems"
import { sampleControlLimits } from "@/scripts/db/seed-controls"
import { controlLimits } from "@/workbooks/03E/control-limits"
import { unfinishedGate } from "@/workbooks/03E/gate"
import {
  INTERLOCKS,
  NO_ALARM,
  NO_TRIP,
  NOT_RISING,
  VARIABLES,
} from "@/workbooks/03E/tables"

const sample = withGivenIds(CONTROL_LIMITS, undefined, sampleControlLimits)

const withRow = (table: string, id: string, cells: JsonObject): JsonObject => ({
  ...sample,
  [table]: tableOf(sample, table).map((row) =>
    row.id === id ? { ...row, ...cells } : row
  ),
})

const withoutRow = (table: string, id: string): JsonObject => ({
  ...sample,
  [table]: tableOf(sample, table).filter((row) => row.id !== id),
})

const live = (payload: JsonObject) => liveValues(CONTROL_LIMITS, payload)!

const definedOf = (payload: JsonObject, row: number) =>
  tableOf(live(payload), VARIABLES)[row]!.defined

const check = (id: string, payload?: JsonObject) =>
  unfinishedGate.checks
    .find((each) => each.id === id)!
    .run({
      records: payload ? { [CONTROL_LIMITS]: payload } : {},
      limits: startingLimits,
    })

const NO_LIMITS = {
  target: null,
  lowTrip: null,
  lowAlarm: null,
  highAlarm: null,
  highTrip: null,
}

// CTL-05 with only these numbers.
const limitsOf = (numbers: JsonObject) =>
  withRow(VARIABLES, "CTL-05", { ...NO_LIMITS, ...numbers })

const at = (column: string, message: string) => ({
  field: VARIABLES,
  row: 4,
  column,
  message,
})

describe("Limit Defined?", () => {
  it.each<[string, JsonObject]>([
    [
      "alarms on both sides and a high trip",
      { lowAlarm: 1.8, target: 2.5, highAlarm: 3.2, highTrip: 4 },
    ],
    [
      "a high alarm and a high trip",
      { target: 48, highAlarm: 65, highTrip: 75 },
    ],
    ["a low alarm and a low trip", { lowTrip: 0.5, lowAlarm: 1, target: 2 }],
    // The same alarm and trip on other sides of the target.
    ["a low trip and a high alarm", { lowTrip: 1, target: 2, highAlarm: 3 }],
  ])("is Yes with %s", (_, numbers) => {
    const payload = limitsOf(numbers)

    expect(definedOf(payload, 4)).toBe("Yes")
    expect(problemsIn(CONTROL_LIMITS, payload)).toEqual([])
  })

  it.each<[string, JsonObject, ReturnType<typeof at>[]]>([
    [
      "no trip",
      { lowAlarm: 130, target: 140, highAlarm: 150 },
      [at("highTrip", NO_TRIP)],
    ],
    [
      "no alarm",
      { target: 140, highTrip: 165 },
      [at("highAlarm", NO_ALARM)],
    ],
    [
      "a trip below its alarm",
      { target: 140, highAlarm: 170, highTrip: 165 },
      [at("highTrip", NOT_RISING)],
    ],
    [
      "two equal numbers",
      { lowAlarm: 140, target: 140, highAlarm: 150, highTrip: 165 },
      [at("target", NOT_RISING)],
    ],
    [
      "two numbers that are equal to six decimals",
      { target: 140, highAlarm: 150, highTrip: 150.0000001 },
      [at("highTrip", NOT_RISING)],
    ],
    [
      "a low trip above everything else, at the first that breaks the order",
      { lowTrip: 200, lowAlarm: 130, target: 140, highAlarm: 150 },
      [at("lowAlarm", NOT_RISING)],
    ],
  ])("is No with %s, and says so at the cell", (_, numbers, problems) => {
    const payload = limitsOf(numbers)

    expect(definedOf(payload, 4)).toBe("No")
    expect(problemsIn(CONTROL_LIMITS, payload)).toEqual(problems)
  })

  it.each(["machines", "variable", "unit", "target", "action", "layer"])(
    "is No without %s",
    (column) => {
      expect(
        definedOf(withRow(VARIABLES, "CTL-05", { [column]: null }), 4)
      ).toBe("No")
    }
  )

  it("says the messages of the sheet's rules", () => {
    expect([NOT_RISING, NO_ALARM, NO_TRIP]).toEqual([
      "Limits must rise from low trip to low alarm, target, high alarm and high trip.",
      "Add a low or a high alarm.",
      "Add a low or a high trip.",
    ])
  })
})

describe("a row nobody has written in", () => {
  it("says nothing yet, and is neither Yes nor No", () => {
    const empty: JsonObject = {
      [VARIABLES]: Array.from({ length: 8 }, () => ({})),
      [INTERLOCKS]: Array.from({ length: 5 }, () => ({ verified: "No" })),
    }

    expect(typedProblems(CONTROL_LIMITS, empty, controlLimits)).toEqual([])
    expect(definedOf(empty, 0)).toBe("-")
    expect(live(empty)).toMatchObject({
      limitsDefined: "0 of 8",
      variablesWithSis: "0",
      interlocksVerified: "0 of 5",
      interlocksWithSis: "0",
    })

    const begun = {
      ...empty,
      [VARIABLES]: [{ variable: "Pressure" }, ...tableOf(empty, VARIABLES).slice(1)],
    }

    expect(
      typedProblems(CONTROL_LIMITS, begun, controlLimits).map(
        ({ row, message }) => [row, message]
      )
    ).toEqual([
      [0, NO_ALARM],
      [0, NO_TRIP],
    ])
    expect(definedOf(begun, 0)).toBe("No")
  })
})

describe("too few rows", () => {
  it("say so under the table", () => {
    expect(
      typedProblems(
        CONTROL_LIMITS,
        {
          [VARIABLES]: tableOf(withoutRow(VARIABLES, "CTL-08"), VARIABLES),
          [INTERLOCKS]: tableOf(withoutRow(INTERLOCKS, "INT-05"), INTERLOCKS),
        },
        controlLimits
        // The picks belong to the other phase, whose machines are not here.
      ).filter(({ row }) => row === undefined)
    ).toEqual([
      { field: VARIABLES, message: "Add at least 8 rows." },
      { field: INTERLOCKS, message: "Add at least 5 rows." },
    ])
  })
})

describe("the totals", () => {
  it("are those of the sheet, and follow the typing", () => {
    expect(live(sample)).toMatchObject({
      limitsDefined: "8 of 8",
      variablesWithSis: "6",
      interlocksVerified: "5 of 5",
      interlocksWithSis: "4",
    })
    expect(
      live(withRow(VARIABLES, "CTL-05", { highAlarm: 170, layer: "BPCS" }))
    ).toMatchObject({ limitsDefined: "7 of 8", variablesWithSis: "5" })
    expect(
      live(withRow(INTERLOCKS, "INT-04", { verified: "No", layer: null }))
    ).toMatchObject({ interlocksVerified: "4 of 5", interlocksWithSis: "3" })
  })
})

describe("CHK-01", () => {
  it("passes on the sample", () => {
    expect(check("CHK-01", sample)).toEqual({ found: "8 of 8" })
  })

  it("names what is wrong, too few rows first", () => {
    expect(
      check("CHK-01", withRow(VARIABLES, "CTL-03", { highTrip: null }))
    ).toEqual({ found: "7 of 8", problem: "Limits not complete: CTL-03." })

    const short = withoutRow(VARIABLES, "CTL-08")

    expect(check("CHK-01", short)).toEqual({
      found: "7 of 7",
      problem: "Only 7 of 8 variables.",
    })
    expect(
      check("CHK-01", {
        ...short,
        [VARIABLES]: tableOf(short, VARIABLES).map((row) => ({
          ...row,
          action: null,
        })),
      }).problem
    ).toBe(
      "Only 7 of 8 variables. Limits not complete: CTL-01, CTL-02, CTL-03, CTL-04, CTL-05 and 2 more."
    )
  })

  it("fails before the screen is saved", () => {
    expect(check("CHK-01").problem).toBe("Only 0 of 8 variables.")
  })
})

describe("CHK-02", () => {
  it("passes on the sample", () => {
    expect(check("CHK-02", sample)).toEqual({ found: "5 of 5" })
  })

  it("names what is wrong, too few rows first", () => {
    expect(
      check("CHK-02", withRow(INTERLOCKS, "INT-04", { verified: "No" }))
    ).toEqual({ found: "4 of 5", problem: "Not verified: INT-04." })
    expect(
      check("CHK-02", withRow(INTERLOCKS, "INT-03", { failSafe: "" })).problem
    ).toBe("Not complete: INT-03.")
    expect(check("CHK-02", withoutRow(INTERLOCKS, "INT-05"))).toEqual({
      found: "4 of 4",
      problem: "Only 4 of 5 interlocks.",
    })
    expect(
      check("CHK-02", {
        ...sample,
        [INTERLOCKS]: tableOf(sample, INTERLOCKS)
          .slice(0, 4)
          .map((row) =>
            row.id === "INT-03"
              ? { ...row, owner: null }
              : row.id === "INT-04"
                ? { ...row, verified: "No" }
                : row
          ),
      }).problem
    ).toBe(
      "Only 4 of 5 interlocks. Not complete: INT-03. Not verified: INT-04."
    )
  })
})

describe("for later phases", () => {
  it("gives each variable with its machines, limits and layer from the saved answers", () => {
    expect(controlVariablesOf(sample)).toHaveLength(8)
    expect(
      controlVariablesOf(
        withRow(VARIABLES, "CTL-05", { machines: "EQ-07, EQ-08" })
      )[4]
    ).toEqual({
      id: "CTL-05",
      machines: ["EQ-07", "EQ-08"],
      variable: "Hot Air Inlet Temperature",
      unit: "°C",
      target: 140,
      lowTrip: undefined,
      lowAlarm: 130,
      highAlarm: 150,
      highTrip: 165,
      action: "Fuel cut",
      layer: "SIS (Safety)",
      hasSis: true,
      isDefined: true,
    })
    expect(controlVariablesOf(undefined)).toEqual([])
  })

  it("gives each interlock with its owners", () => {
    expect(
      interlocksOf(withRow(INTERLOCKS, "INT-02", { owner: "CA, AN" }))[1]
    ).toEqual({
      id: "INT-02",
      name: "Dryer Over-Temp Thermal Trip",
      condition: "TT-701 > 165 °C OR Blower VFD fault",
      action: "Cut heater fuel, open dump damper, keep fan on",
      failSafe: "Heater Off / Damper Safe",
      layer: "SIS",
      owners: ["CA", "AN"],
      hasSis: true,
      isComplete: true,
      isVerified: true,
    })
    expect(interlocksOf(undefined)).toEqual([])
  })
})

describe("until the phase is finished", () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.resetModules()
  })

  it.each([
    ["production", false],
    ["test", true],
  ])("the screen and its gate are in %s: %s", async (environment, isThere) => {
    vi.resetModules()
    vi.stubEnv("NODE_ENV", environment)

    const { registeredTools } = await import("@/lib/tools")
    const { allGates } = await import("@/workbooks/gates")

    expect(registeredTools.some(({ id }) => id === "03E-P5.1")).toBe(isThere)
    expect("03E" in allGates).toBe(isThere)
  })
})
