import { getApp } from "@imhogen/engine/app-definition"
import { afterEach, describe, expect, it, vi } from "vitest"

import { studentRoles } from "@/db/schema"
import type { Workbook } from "@/db/workbook-list"

import { chaptersOf } from "./thesis"

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

// As a server starts: every module is read again.
async function start(environment: "production" | "development" | "test") {
  vi.resetModules()
  vi.stubEnv("NODE_ENV", environment)

  const { registeredTools } = await import("./tools")
  const { workbookTools } = await import("@/server/workbook-tools")

  return {
    registered: registeredTools.map(({ id, workbook }) => [workbook, id]),
    listed: Object.entries(workbookTools).flatMap(([workbook, ids]) =>
      ids.map((id) => [workbook, id])
    ),
    matrix: getApp().access.matrix,
  }
}

const FIRST_PHASE = [
  "02A-P1.1",
  "02A-P1.2",
  "02A-P1.3",
  "02A-P1.4",
  "02A-P1.5",
  "02A-P1.6",
  "02A-P2.1",
  "02A-P2.2",
].map((id) => ["02A", id])

const CONCEPTS = [
  "02B-P3a",
  "02B-P3b",
  "02B-P4.1",
  "02B-P4.2",
  "02B-P4.3",
  "02B-P4.4-4.5",
].map((id) => ["02B", id])

const LAYOUT = [
  "02C-P5a.1-2",
  "02C-P5a.3-4",
  "02C-P5a.5",
  "02C-P5b.1-2",
  "02C-S02.3.3",
].map((id) => ["02C", id])

const SIMULATION = ["02D-P4.1", "02D-P4.2", "02D-P4.3"].map((id) => ["02D", id])

const MAP_PROCESS = ["03A-P1.1", "03A-P1.2", "03A-P1.3", "03A-P1.4"].map(
  (id) => ["03A", id]
)

const CAPACITY = ["03B-P2.1", "03B-P2.2", "03B-P2.3", "03B-P2.4"].map((id) => [
  "03B",
  id,
])

const NEW_LINE = ["03C-P3.1", "03C-P3.2", "03C-P3.3", "03C-P3.4"].map((id) => [
  "03C",
  id,
])

const EQUIPMENT = ["03D-P4.1", "03D-P4.2", "03D-P4.3", "03D-P4.4"].map((id) => [
  "03D",
  id,
])

const CONTROLS = ["03E-P5.1", "03E-P5.2", "03E-P5.3", "03E-P5.4"].map((id) => [
  "03E",
  id,
])

const ARRANGED = ["03F-P6.1", "03F-P6.2", "03F-P6.3"].map((id) => ["03F", id])

const STANDARD_WORK = ["03G-P7.1", "03G-P7.2", "03G-P7.3"].map((id) => [
  "03G",
  id,
])

const RESEARCH = ["04A-P1.1", "04A-P1.2", "04A-P1.3", "04A-P1.4"].map((id) => [
  "04A",
  id,
])

const INVESTIGATE = [
  "04B-P2.1",
  "04B-P2.2",
  "04B-P2.3",
  "04B-P2.4",
  "04B-P2.5",
].map((id) => ["04B", id])

const LITERATURE = ["04C-P3.1", "04C-P3.2", "04C-P3.3", "04C-P3.4"].map(
  (id) => ["04C", id]
)

const COMPARE = ["04D-P4.1", "04D-P4.2", "04D-P4.3", "04D-P4.4"].map((id) => [
  "04D",
  id,
])

const FEASIBILITY = ["04E-P5.1", "04E-P5.2", "04E-P5.3", "04E-P5.4"].map(
  (id) => ["04E", id]
)

const PARTS = ["02E-P6.1", "02E-P6.2", "02E-P6.3"].map((id) => ["02E", id])

const PROTOTYPE = ["02F-P6.1", "02F-P6.2", "02F-P6.3"].map((id) => ["02F", id])

const EXPERIMENTS = ["04F-P6.1", "04F-P6.2", "04F-P6.3", "04F-P6.4"].map(
  (id) => ["04F", id]
)

const PROOF = ["04G-P7.1", "04G-P7.2", "04G-P7.3", "04G-P7.4", "04G-P7.5"].map(
  (id) => ["04G", id]
)

const thesisOf = (workbook: Workbook) =>
  chaptersOf(workbook).map(({ toolId }) => [workbook, toolId])

const CLOSING = [
  ["02G", "02G-P7.1"],
  ["02G", "02G-P7.3"],
  ...thesisOf("02G"),
  ["02G", "02G-SLIDES"],
]

const CLOSING_LINE = [
  ["03H", "03H-P8.1"],
  ["03H", "03H-P8.3"],
  ...thesisOf("03H"),
  ["03H", "03H-SLIDES"],
]

const CLOSING_RESEARCH = [
  ["04H", "04H-P8.1"],
  ["04H", "04H-P8.3"],
  ...thesisOf("04H"),
  ["04H", "04H-SLIDES"],
]

const BUILT = [
  ...FIRST_PHASE,
  ...CONCEPTS,
  ...LAYOUT,
  ...SIMULATION,
  ...PARTS,
  ...PROTOTYPE,
  ...CLOSING,
  ...MAP_PROCESS,
  ...CAPACITY,
  ...NEW_LINE,
  ...EQUIPMENT,
  ...CONTROLS,
  ...ARRANGED,
  ...STANDARD_WORK,
  ...CLOSING_LINE,
  ...RESEARCH,
  ...INVESTIGATE,
  ...LITERATURE,
  ...COMPARE,
  ...FEASIBILITY,
  ...EXPERIMENTS,
  ...PROOF,
  ...CLOSING_RESEARCH,
]

describe("the registered screens", () => {
  it("are the built screens of 02A, 02B, 02C, 02D, 02E, 02F, 02G, 03A, 03B, 03C, 03H, 04A, 04B, 04C, 04D, 04E, 04F and 04H in production, with their rights, and no sample", async () => {
    const { registered, listed, matrix } = await start("production")

    expect(registered).toEqual(BUILT)
    expect(listed).toEqual(registered)
    expect(Object.keys(matrix)).toEqual(BUILT.map(([, id]) => id))

    const { allGates } = await import("@/workbooks/gates")

    expect(Object.keys(allGates)).toEqual([
      "02A",
      "02B",
      "02C",
      "02D",
      "02E",
      "02F",
      "02G",
      "03A",
      "03B",
      "03C",
      "03D",
      "03E",
      "03F",
      "03G",
      "03H",
      "04A",
      "04B",
      "04C",
      "04D",
      "04E",
      "04F",
      "04G",
      "04H",
    ])
    expect(allGates["02D"]?.checks.map(({ id }) => id)).toEqual([
      "G-4.1",
      "G-4.2",
      "G-4.3",
      "G-4.4",
      "G-4.5",
      "G-4.6",
    ])
    expect(allGates["02D"]!.releases).toHaveLength(5)
    expect(allGates["02E"]?.checks.map(({ id }) => id)).toEqual([
      "G-5.1",
      "G-5.2",
      "G-5.3",
      "G-5.4",
      "G-5.5",
      "G-5.6",
      "G-5.7",
    ])
    expect(allGates["02E"]!.releases.map(({ id }) => id)).toEqual([
      "REL-01",
      "REL-02",
      "REL-03",
      "REL-04",
      "REL-05",
    ])
    expect(allGates["04B"]?.checks.map(({ id }) => id)).toEqual([
      "CHK-01",
      "CHK-02",
      "CHK-03",
      "CHK-04",
      "CHK-05",
    ])
    expect(allGates["04C"]?.checks.map(({ id }) => id)).toEqual([
      "CHK-01",
      "CHK-02",
      "CHK-03",
      "CHK-04",
      "CHK-05",
      "CHK-06",
    ])
    expect(allGates["04C"]!.releases).toHaveLength(4)
    expect(allGates["03C"]!.checks).toHaveLength(7)
    expect(allGates["03C"]!.releases).toHaveLength(4)
    expect(allGates["03D"]!.checks).toHaveLength(8)
    expect(allGates["03D"]!.releases).toHaveLength(4)
    expect(allGates["03E"]!.checks).toHaveLength(8)
    expect(allGates["03E"]!.releases).toHaveLength(4)
  })

  it("are the same in development and in tests, as no workbook is unfinished", async () => {
    for (const environment of ["development", "test"] as const) {
      expect((await start(environment)).registered).toEqual(BUILT)
    }
  })

  // A stand-in for a workbook that still misses screens, which no real one is.
  it("have those of an unfinished workbook beside them in development and in tests, and never in production", async () => {
    for (const [environment, isThere] of [
      ["development", true],
      ["test", true],
      ["production", false],
    ] as const) {
      await start(environment)

      const { inUse, inUseByWorkbook } = await import("@/server/workbook-tools")

      expect(inUse(["finished"], ["misses some"])).toEqual(
        isThere ? ["finished", "misses some"] : ["finished"]
      )
      expect(
        inUseByWorkbook<Record<string, string[]>>(
          { finished: ["F-1"] },
          { unfinished: ["U-1"] }
        )
      ).toEqual({
        finished: ["F-1"],
        ...(isThere && { unfinished: ["U-1"] }),
      })
    }
  })
})

describe("every screen", () => {
  it("is listed under its own workbook, which gives its permissions", async () => {
    const { registered, listed, matrix } = await start("test")

    expect(listed).toEqual(registered)

    for (const [, id] of registered) {
      expect(matrix[id!]).toEqual({
        ...Object.fromEntries(studentRoles.map((role) => [role, "RW"])),
        SUP: "RA",
        CoSupervisor: "RO",
        Observer: "RO",
        Mentor: "RO",
      })
    }
  })
})
