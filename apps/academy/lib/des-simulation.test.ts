import type { JsonObject } from "@imhogen/engine/db/schema"
import { drawingOf } from "@imhogen/engine/fields/diagrams"
import { describe, expect, it } from "vitest"

import "@/lib/tools"
import {
  calibrationOf,
  errorOf,
  scenariosOf,
  simulationValues,
} from "@/lib/des-simulation"
import { tableOf } from "@/lib/gate"
import { gateOf } from "@/lib/gates"
import {
  limitFieldsOf,
  startingLimits,
  type LimitsNow,
} from "@/lib/project-limits"
import { DES_SIMULATION } from "@/lib/tool-id"
import { typedProblems } from "@/lib/typed-problems"
import { sampleSimulation } from "@/scripts/db/seed-factory-layout"
import { desSimulation } from "@/workbooks/03F/des-simulation"
import {
  withAdded,
  withIds,
  withoutRow,
  withRow,
} from "@/workbooks/03F/testing"

const sample: JsonObject = {
  ...withIds(sampleSimulation, { scenarios: "SCN" }),
  lastScenario: 4,
}

const limits: LimitsNow = { ...startingLimits, target_throughput: 1000 }

const calibration = (place: number, cells: JsonObject, payload = sample) =>
  withRow(payload, "calibration", place, cells)

const scenario = (place: number, cells: JsonObject, payload = sample) =>
  withRow(payload, "scenarios", place, cells)

const cells = (payload: JsonObject, table: string, now = limits) =>
  tableOf(simulationValues(payload, { limits: now }), table)

const check = (
  id: string,
  payload: JsonObject | undefined,
  now: LimitsNow = limits
) => {
  const { found, problem } = gateOf("03F")
    .checks.find((each) => each.id === id)!
    .run({ records: { [DES_SIMULATION]: payload }, limits: now })

  return [found, problem]
}

const said = (payload: JsonObject) =>
  typedProblems(DES_SIMULATION, payload, desSimulation, { limits, records: {} })

// CAL-04 as the issue has it off.
const off = calibration(3, { simulated: 250 })

describe("the error of a calibration", () => {
  it.each([
    [860, 848, 1.395349],
    [48, 48.8, 1.666667],
    [4.2, 4.1, 2.380952],
    [271.5, 265, 2.394107],
    [100, 105, 5],
    [100, 94.9, 5.1],
    [100, 0, 100],
    [0, 50, undefined],
    [-1, 50, undefined],
    [undefined, 50, undefined],
    [100, undefined, undefined],
    [100, -1, undefined],
  ])("of %s simulated as %s is %s", (baseline, simulated, error) => {
    expect(errorOf(baseline, simulated)).toBe(error)
  })

  it("passes at the limit and not over it", () => {
    const at = (simulated: number, now = limits) =>
      cells(calibration(0, { baseline: 100, simulated }), "calibration", now)[0]

    expect(at(105)).toMatchObject({
      error: "5.00%",
      limit: "5%",
      result: "Pass",
    })
    expect(at(94.9)).toMatchObject({ error: "5.10%", result: "Recalibrate" })
    expect(
      at(102.1, { ...limits, simulation_error_limit: 2 })
    ).toMatchObject({ limit: "2%", result: "Recalibrate" })
  })

  it("is shown for each row, with the largest and how many pass", () => {
    expect(simulationValues(sample, { limits })).toMatchObject({
      calibration: ["1.40%", "1.67%", "2.38%", "2.39%"].map((error) => ({
        approved: "-",
        error,
        result: "Pass",
      })),
      largestError: "2.39%",
      calibrated: "4 of 4",
    })
    expect(calibrationOf(sample, limits)).toMatchObject({
      largestError: 2.394107,
      isCalibrated: true,
    })
  })

  it("is none without a baseline, never 0%", () => {
    for (const baseline of [null, 0]) {
      const payload = calibration(2, { baseline })

      expect(cells(payload, "calibration")[2]).toMatchObject({
        error: "-",
        result: "-",
      })
      expect(calibrationOf(payload, limits).isCalibrated).toBe(false)
    }

    expect(simulationValues({}, { limits })).toMatchObject({
      largestError: "-",
      calibrated: "0 of 4",
      scenariosOnTarget: "-",
      bestScenario: "-",
    })
  })

  it("shows the approved figures and never uses them", () => {
    const shown = simulationValues(sample, {
      limits,
      approved: { "CAL-01": 533.333333, "CAL-02": 48, "CAL-04": 271.5 },
    })

    expect(
      tableOf(shown, "calibration").map(({ approved }) => approved)
    ).toEqual(["533.33", "48", "-", "271.5"])
    expect(shown).toMatchObject({ calibrated: "4 of 4", largestError: "2.39%" })
  })
})

describe("the scenarios", () => {
  it("gain on the simulated throughput of CAL-01 and meet the target or not", () => {
    expect(
      scenariosOf(sample, limits).rows.map(({ id, gain, meetsTarget }) => [
        id,
        gain,
        meetsTarget,
      ])
    ).toEqual([
      ["SCN-01", 0, false],
      ["SCN-02", 27.948113, true],
      ["SCN-03", 42.688679, true],
      ["SCN-04", 22.641509, true],
    ])
    expect(cells(sample, "scenarios")).toEqual([
      { gain: "0.00%", target: "1,000", meetsTarget: "No" },
      { gain: "27.95%", target: "1,000", meetsTarget: "Yes" },
      { gain: "42.69%", target: "1,000", meetsTarget: "Yes" },
      { gain: "22.64%", target: "1,000", meetsTarget: "Yes" },
    ])
    expect(simulationValues(sample, { limits })).toMatchObject({
      scenariosOnTarget: "3 of 4",
      bestScenario: "SCN-03, 1,210 kg/hr",
    })
  })

  it("keep their base when the first scenario is removed", () => {
    expect(
      scenariosOf(withoutRow(sample, "scenarios", 0), limits).rows[0]
    ).toMatchObject({ id: "SCN-02", gain: 27.948113 })
  })

  it.each([
    [1000, "Yes"],
    [999.9, "No"],
  ])("with %s against 1,000 say %s", (throughput, answer) => {
    expect(
      cells(scenario(0, { throughput }), "scenarios")[0]
    ).toMatchObject({ meetsTarget: answer })
  })

  it("prove nothing while a row is not on Pass", () => {
    for (const payload of [
      off,
      calibration(2, { baseline: null }),
      // Nobody can tell where its numbers are from, though they are close enough.
      calibration(2, { source: "" }),
    ]) {
      const shown = simulationValues(payload, { limits })

      for (const row of tableOf(shown, "scenarios")) {
        expect(row).toEqual({ gain: "-", target: "1,000", meetsTarget: "-" })
      }

      expect(shown).toMatchObject({
        scenariosOnTarget: "-",
        bestScenario: "-",
      })
      expect(scenariosOf(payload, limits).best).toBeUndefined()
    }

    expect(cells(off, "calibration")[3]).toMatchObject({
      error: "7.92%",
      result: "Recalibrate",
    })
  })

  it("have no target while none is set, but gains and a best one", () => {
    const shown = simulationValues(sample, { limits: startingLimits })

    expect(tableOf(shown, "scenarios")[2]).toEqual({
      gain: "42.69%",
      target: "-",
      meetsTarget: "-",
    })
    expect(shown).toMatchObject({
      scenariosOnTarget: "-",
      bestScenario: "SCN-03, 1,210 kg/hr",
    })
  })

  it("name every best one, only of the complete ones", () => {
    const best = (payload: JsonObject) =>
      simulationValues(payload, { limits }).bestScenario

    expect(best(scenario(1, { throughput: 1210 }))).toBe(
      "SCN-02, SCN-03, 1,210 kg/hr"
    )
    expect(best(scenario(2, { recommendation: "" }))).toBe(
      "SCN-02, 1,085 kg/hr"
    )

    // Just added, by the ID its save will give it.
    expect(
      best(
        withAdded(sample, "scenarios", {
          configuration: "Three presses",
          throughput: 1300,
          utilization: 70,
          leadTime: 140,
          recommendation: "Too costly",
        })
      )
    ).toBe("SCN-05, 1,300 kg/hr")
  })

  it("leave a row nobody has written in out of the total", () => {
    expect(
      simulationValues(withAdded(sample, "scenarios", {}), { limits })
        .scenariosOnTarget
    ).toBe("3 of 4")
  })
})

describe("the chart of the scenarios", () => {
  const drawn = (now: LimitsNow) => {
    const field = desSimulation.fields.find(
      ({ key }) => key === "throughputChart"
    )!

    if (field.type !== "diagram") {
      throw new Error("not a diagram")
    }

    const live = cells(sample, "scenarios", now)

    const drawing = drawingOf(desSimulation.fields, field, {
      ...sample,
      scenarios: tableOf(sample, "scenarios").map((row, index) => ({
        ...row,
        ...live[index],
      })),
    })

    if (drawing.kind !== "chart") {
      throw new Error("not a chart")
    }

    return drawing
  }

  it("has a bar for each, the target as a line, and those below it wrong", () => {
    const { points, limit } = drawn(limits)

    expect(
      points.map(({ name, values }) => [
        name,
        values[0]?.value,
        values[0]?.isWrong,
      ])
    ).toEqual([
      ["SCN-01", 848, true],
      ["SCN-02", 1085, false],
      ["SCN-03", 1210, false],
      ["SCN-04", 1040, false],
    ])
    expect(limit).toMatchObject({ name: "Target", number: 1000 })
  })

  it("has no line while no target is set", () => {
    const { points, limit } = drawn(startingLimits)

    expect(points).toHaveLength(4)
    expect(limit).toBeUndefined()
  })
})

describe("what is wrong as it is typed", () => {
  it("is said at the cell", () => {
    expect(said(sample)).toEqual([])
    expect(said(calibration(1, { simulated: -1 }))).toEqual([
      {
        field: "calibration",
        row: 1,
        column: "simulated",
        message: "Enter 0 or more.",
      },
    ])
    expect(said(calibration(1, { simulated: 0 }))).toEqual([])

  })

  it("is said of too few scenarios, and not of an empty screen", () => {
    expect(said(withoutRow(sample, "scenarios", 0))).toEqual([
      { field: "scenarios", message: "Add at least 4 rows." },
    ])
    expect(said({ calibration: [{}, {}, {}, {}], scenarios: [{}, {}, {}, {}] })).toEqual(
      []
    )
  })
})

describe("CHK-05", () => {
  it("passes with four rows on Pass", () => {
    expect(check("CHK-05", sample)).toEqual([
      "4 of 4, largest error 2.39%",
      undefined,
    ])
  })

  it("names what is not complete and what is off", () => {
    expect(check("CHK-05", off)).toEqual([
      "3 of 4, largest error 7.92%",
      "More than 5% off: CAL-04 (7.92%). Calibrate the model again.",
    ])
    expect(check("CHK-05", calibration(2, { baseline: 0 }))).toEqual([
      "3 of 4, largest error 2.39%",
      "Not complete: CAL-03.",
    ])
    expect(check("CHK-05", calibration(2, { source: " " }))).toEqual([
      "3 of 4, largest error 2.39%",
      "Not complete: CAL-03.",
    ])
    expect(check("CHK-05", calibration(2, { simulated: null }, off))[1]).toBe(
      "Not complete: CAL-03. More than 5% off: CAL-04 (7.92%). Calibrate the model again."
    )
    expect(check("CHK-05", undefined)).toEqual([
      "0 of 4, largest error -",
      "Not complete: CAL-01, CAL-02, CAL-03, CAL-04.",
    ])
  })

  it("follows the project's limit", () => {
    expect(
      check("CHK-05", sample, { ...limits, simulation_error_limit: 2 })[1]
    ).toBe(
      "More than 2% off: CAL-03 (2.38%), CAL-04 (2.39%). Calibrate the model again."
    )
  })
})

describe("CHK-06", () => {
  it("passes with two complete scenarios on the target", () => {
    expect(check("CHK-06", sample)).toEqual([
      "3 of 4 meet 1,000 kg/hr, best 1,210",
      undefined,
    ])
    expect(check("CHK-06", scenario(3, { throughput: 900 }))).toEqual([
      "2 of 4 meet 1,000 kg/hr, best 1,210",
      undefined,
    ])
  })

  it("says a missing target alone, then a model that is not calibrated alone", () => {
    const short = withoutRow(off, "scenarios", 0)

    expect(check("CHK-06", short, startingLimits)).toEqual([
      "-",
      "The target throughput is not set. Ask your supervisor to set it.",
    ])
    expect(check("CHK-06", short)).toEqual(["-", "Calibrate the model first."])
    expect(check("CHK-06", undefined)[1]).toBe("Calibrate the model first.")
  })

  it("says every other reason, one after the other", () => {
    expect(check("CHK-06", withoutRow(sample, "scenarios", 0))[1]).toBe(
      "Only 3 of 4 scenarios."
    )
    expect(check("CHK-06", scenario(1, { configuration: "" }))[1]).toBe(
      "Not complete: SCN-02."
    )
    expect(check("CHK-06", scenario(1, { leadTime: 0 }))[1]).toBe(
      "Not complete: SCN-02."
    )
    expect(
      check("CHK-06", sample, { ...limits, target_throughput: 1100 })
    ).toEqual([
      "1 of 4 meet 1,100 kg/hr, best 1,210",
      "Only 1 of 2 scenarios reaches 1,100 kg/hr.",
    ])
    expect(
      check(
        "CHK-06",
        scenario(0, { utilization: null }, withoutRow(sample, "scenarios", 0)),
        { ...limits, target_throughput: 2000 }
      )[1]
    ).toBe(
      "Only 3 of 4 scenarios. Not complete: SCN-02. Only 0 of 2 scenarios reach 2,000 kg/hr."
    )
  })

  it("names five at most", () => {
    const empty = Array.from({ length: 7 }, (_, index) => ({
      id: `SCN-0${index + 1}`,
    }))

    expect(check("CHK-06", { ...sample, scenarios: empty })[1]).toMatch(
      /^Not complete: SCN-01, SCN-02, SCN-03, SCN-04, SCN-05 and 2 more\./
    )
  })
})

describe("the two limits", () => {
  it.each([
    ["simulation_error_limit", "5", true],
    ["simulation_error_limit", "2", true],
    ["simulation_error_limit", "0.1", true],
    ["simulation_error_limit", "6", false],
    ["simulation_error_limit", "0.05", false],
    ["target_throughput", "0.5", true],
    ["target_throughput", "1,000", true],
    ["target_throughput", "0", false],
  ])("%s takes %s: %s", (key, value, isTaken) => {
    expect(
      limitFieldsOf(key).safeParse({ value, reason: "Agreed" }).success
    ).toBe(isTaken)
  })
})
