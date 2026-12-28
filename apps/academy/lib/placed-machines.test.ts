import { describe, expect, it } from "vitest"

import type { JsonObject } from "@/db/schema"
import type { GateWork } from "@/lib/gate"

import {
  areaText,
  floorAreaOf,
  machinesFit,
  placedMachinesOf,
  placedProblems,
  placedValues,
} from "./placed-machines"

const SIDES = { length: 820, width: 660 }

const known = (id: string) => ({
  machine: id,
  name: `Machine ${id}`,
  ...SIDES,
  height: 910,
  dryMass: 57.6,
})

const given: GateWork["given"] = {
  finishedMachines: { rows: [known("EQ-02"), known("EQ-05")] },
}

const placed = (row: JsonObject = {}): JsonObject => ({
  machine: "EQ-02",
  sizeUsed: "Finished machine",
  zone: "ZN-02",
  count: 1,
  ...row,
})

const work = (rows: JsonObject[], equipArea: number | null = 32) => ({
  zones: [
    { id: "ZN-01", name: "Reception", equipArea: 24 },
    { id: "ZN-02", name: "Peeling", equipArea },
  ],
  finishedMachines: rows,
})

describe("the floor area of a finished machine", () => {
  it.each([
    [1, 0.5412, "0.54"],
    [3, 1.6236, "1.62"],
  ])("of %d machines is %d, shown as %s", (count, area, text) => {
    expect(floorAreaOf(SIDES, count)).toBe(area)
    expect(areaText(area)).toBe(text)
  })

  it.each([undefined, 0, -1, 1.5])(
    "is not known with %s for how many",
    (count) => {
      expect(floorAreaOf(SIDES, count)).toBeUndefined()
    }
  )
})

describe("the worked-out cells", () => {
  const cells = (row: JsonObject) =>
    placedValues(work([row]), given).finishedMachines

  it("follow what is chosen", () => {
    const facts = {
      name: "Machine EQ-02",
      size: "820 x 660 x 910",
      dryMass: "57.6",
    }

    expect(cells({ machine: "EQ-02" })).toEqual([{ ...facts, floorArea: "-" }])
    expect(cells(placed())).toEqual([{ ...facts, floorArea: "0.54" }])
    expect(cells(placed({ count: null }))).toEqual([
      { ...facts, floorArea: "-" },
    ])
    expect(cells(placed({ sizeUsed: "Planned size" }))).toEqual([
      { ...facts, floorArea: "-" },
    ])
  })

  it("are not there without a machine", () => {
    expect(placedValues(work([]), given)).toEqual({})
  })
})

describe("a row", () => {
  it.each([
    ["with nothing chosen", { machine: "EQ-02" }, false],
    [
      "on Planned size alone",
      { machine: "EQ-02", sizeUsed: "Planned size" },
      true,
    ],
    ["on Finished machine alone", placed({ zone: null, count: null }), false],
    ["without a zone", placed({ zone: null }), false],
    ["without a number", placed({ count: null }), false],
    ["with a wrong number", placed({ count: 0 }), false],
    ["with everything", placed(), true],
  ])("%s is filled in: %s", (_, row, isComplete) => {
    expect(placedMachinesOf(work([row]), given)[0]!.isComplete).toBe(isComplete)
  })

  it.each([0, -2, 1.5])("takes no %d for how many", (count) => {
    expect(placedProblems(work([placed({ count })]))).toEqual([
      {
        field: "finishedMachines",
        row: 0,
        column: "count",
        message: "Enter a whole number above 0.",
      },
    ])
  })

  it("asks for no number with Planned size", () => {
    expect(
      placedProblems(work([placed({ sizeUsed: "Planned size", count: 0 })]))
    ).toEqual([])
  })
})

describe("CHK-07 Finished machines fit their zones", () => {
  const two = [placed(), placed({ machine: "EQ-05" })]

  it.each([
    ["32 with one", 32, [placed()], "1 of 1", undefined],
    ["exactly its area", 0.5412, [placed()], "1 of 1", undefined],
    ["exactly three", 1.6236, [placed({ count: 3 })], "1 of 1", undefined],
    [
      "too little for one",
      0.5,
      [placed()],
      "0 of 1",
      "ZN-02 is too small: its finished machines need 0.54 m².",
    ],
    [
      // Compared as it is, and not as it is shown.
      "the shown area only",
      0.54,
      [placed()],
      "0 of 1",
      "ZN-02 is too small: its finished machines need 0.54 m².",
    ],
    [
      "too little for two",
      1,
      two,
      "0 of 1",
      "ZN-02 is too small: its finished machines need 1.08 m².",
    ],
    ["enough for two", 1.0824, two, "1 of 1", undefined],
  ])("with %s", (_, equipArea, rows, found, problem) => {
    expect(machinesFit(work(rows, equipArea), given)).toEqual({
      found,
      ...(problem && { problem }),
    })
  })

  it("counts only the zones with a finished machine", () => {
    expect(
      machinesFit(
        work([placed(), placed({ machine: "EQ-05", zone: "ZN-01" })], 0.5),
        given
      ).found
    ).toBe("1 of 2")
  })

  it("says None, and passes, with none in any zone", () => {
    for (const rows of [
      [],
      [placed({ sizeUsed: "Planned size" })],
      [{ machine: "EQ-02" }],
    ]) {
      expect(machinesFit(work(rows, 0.1), given)).toEqual({ found: "None" })
    }

    expect(machinesFit(undefined, undefined)).toEqual({ found: "None" })
  })
})
