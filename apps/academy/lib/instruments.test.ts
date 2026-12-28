import type { JsonObject } from "@imhogen/engine/db/schema"
import { withGivenIds } from "@imhogen/engine/records/kept-ids"
import {
  brokenIdPicks,
  brokenInheritedLinks,
} from "@imhogen/engine/tools/registry"
import { afterEach, describe, expect, it, vi } from "vitest"

import { tableOf } from "@/lib/gate"
import {
  channelRowsOf,
  instrumentsOf,
  orphansOf,
  pidSheetsOf,
  savedOrphans,
} from "@/lib/instruments"
import { liveValues, problemsIn } from "@/lib/live-values"
import { startingLimits } from "@/lib/project-limits"
import { CONTROL_LIMITS, INSTRUMENT_PID } from "@/lib/tool-id"
import { registeredTools } from "@/lib/tools"
import { typedProblems } from "@/lib/typed-problems"
import { sampleControlLimits } from "@/scripts/db/seed-controls"
import { sampleSchedule } from "@/scripts/db/seed-equipment"
import {
  completeInstruments,
  sampleInstruments,
} from "@/scripts/db/seed-instruments"
import { unfinishedGate } from "@/workbooks/03E/gate"
import { instrumentPid } from "@/workbooks/03E/instrument-pid"
import {
  CHANNELS,
  INSTRUMENTS,
  MACHINES,
  SHEETS,
} from "@/workbooks/03E/instrument-tables"
import { INTERLOCKS, VARIABLES } from "@/workbooks/03E/tables"

const controls = withGivenIds(CONTROL_LIMITS, undefined, sampleControlLimits)

const file = "file:00000000-0000-4000-8000-000000000001"

const drawing = { scene: file, image: file }

const machines = tableOf(sampleSchedule, "equipment").map((row, index) => ({
  ...row,
  id: `EQ-${String(index + 1).padStart(2, "0")}`,
}))

// As a phase reads it, with the machines of P4.1 and a drawing on each sheet.
const saved = (values: JsonObject): JsonObject => {
  const given = withGivenIds(INSTRUMENT_PID, undefined, values)

  return {
    ...given,
    [SHEETS]: tableOf(given, SHEETS).map((row) => ({ ...row, drawing })),
    [MACHINES]: machines,
  }
}

const sample = saved(sampleInstruments)

const complete = saved(completeInstruments)

const withRow = (
  table: string,
  index: number,
  cells: JsonObject,
  from = complete
): JsonObject => ({
  ...from,
  [table]: tableOf(from, table).map((row, at) =>
    at === index ? { ...row, ...cells } : row
  ),
})

const withoutRow = (table: string, index: number, from = complete) => ({
  ...from,
  [table]: tableOf(from, table).filter((_, at) => at !== index),
})

const limitsAt = (percent: number) => ({
  ...startingLimits,
  spare_plc_channels: percent,
})

const live = (payload: JsonObject, limits = startingLimits) =>
  liveValues(INSTRUMENT_PID, payload, {
    limits,
    records: { [INSTRUMENT_PID]: payload, [CONTROL_LIMITS]: controls },
  })!

const check = (
  id: string,
  payload?: JsonObject,
  { p51 = controls, limits = startingLimits } = {}
) =>
  unfinishedGate.checks
    .find((each) => each.id === id)!
    .run({
      records: {
        [CONTROL_LIMITS]: p51,
        ...(payload && { [INSTRUMENT_PID]: payload }),
      },
      limits,
    })

// An index with only so many rows of one type, and its module.
const withChannels = (active: number, chosen: number | null, ups: string) => ({
  [INSTRUMENTS]: Array.from({ length: active }, () => ({ ioType: "AI" })),
  [CHANNELS]: [{ module: "Module", chosen, ups }],
})

describe("the channels", () => {
  it.each([
    [9, 20, 11, 16, "Yes", "77.8%", "Pass"],
    [9, 20, 11, 10, "Yes", "11.1%", "Add Spare"],
    [9, 20, 11, 16, "No", "77.8%", "Add Spare"],
    [10, 20, 12, 12, "Yes", "20.0%", "Pass"],
    [1, 20, 2, 4, "Yes", "300.0%", "Pass"],
    [9, 100, 18, 16, "Yes", "77.8%", "Add Spare"],
    // 100 × 7% is 7.000000000000001 before it is rounded.
    [100, 7, 107, 107, "Yes", "7.0%", "Pass"],
    [9, 20, 11, null, "Yes", "-", "Add Spare"],
    // Not a number of channels.
    [9, 20, 11, 16.5, "Yes", "-", "Add Spare"],
    [9, 20, 11, -1, "Yes", "-", "Add Spare"],
  ])(
    "%i active at %i%% need %i; %s with UPS %s is %s, %s",
    (active, limit, needed, chosen, ups, ratio, gate) => {
      expect(
        tableOf(
          live(withChannels(active, chosen, ups), limitsAt(limit)),
          CHANNELS
        )[0]
      ).toEqual({
        active: String(active),
        spare: String(needed - active),
        needed: String(needed),
        ratio,
        gate,
      })
    }
  )

  it("ask nothing of a type with no active one", () => {
    const payload = withChannels(0, null, "No")

    expect(tableOf(live(payload), CHANNELS)[0]).toEqual({
      active: "0",
      spare: "-",
      needed: "0",
      ratio: "-",
      gate: "-",
    })
    expect(problemsIn(INSTRUMENT_PID, payload)).toEqual([])
  })
})

describe("the sample", () => {
  it("has the totals of the sheet, and the four tags its interlocks alone name", () => {
    expect(live(sample)).toMatchObject({
      tagsOnSheets: "12 of 12",
      plcSynced: "12 of 12",
      activeChannels: "12",
      chosenChannels: "52",
      spareChannels: "40, 333.3%",
      orphansOnNoSheet: "None",
      orphansNotInIndex: "None",
      orphansNamed:
        "IT-401 (INT-03), HS-002 (INT-04), HS-003 (INT-04), HS-004 (INT-04)",
      machinesOnNoSheet: "None",
    })
    expect(
      tableOf(live(sample), CHANNELS).map(({ active, needed, gate }) => [
        active,
        needed,
        gate,
      ])
    ).toEqual([
      ["9", "11", "Pass"],
      ["1", "2", "Pass"],
      ["1", "2", "Pass"],
      ["1", "2", "Pass"],
    ])
    expect(tableOf(live(sample), INSTRUMENTS)[11]).toEqual({
      onSheets: "PID-01, PID-02",
      inPid: "Yes",
    })
  })

  it("follows a changed tag on both sides", () => {
    const changed = live(withRow(INSTRUMENTS, 8, { tag: "tt-703" }, sample))

    expect(tableOf(changed, INSTRUMENTS)[8]).toEqual({
      onSheets: "-",
      inPid: "No",
    })
    expect(changed).toMatchObject({
      tagsOnSheets: "11 of 12",
      orphansOnNoSheet: "TT-703",
      orphansNotInIndex: "TT-702",
    })
  })
})

describe("what does not match", () => {
  it("names a tag once, with every text that has it", () => {
    expect(
      orphansOf({
        index: ["PT-101", "WT-501"],
        sheets: [{ tags: ["PT-101", "FT-102"], machines: ["EQ-01", "EQ-99"] }],
        machines: ["EQ-01", "EQ-06"],
        texts: [
          { name: "INT-01", text: "PT-101 or HS-001..002" },
          { name: "INT-02", text: "HS-002" },
          { name: "INT-02", text: "HS-002 again" },
        ],
      })
    ).toEqual({
      onNoSheet: ["WT-501"],
      notInIndex: ["FT-102"],
      named: [
        { tag: "HS-001", in: ["INT-01"] },
        { tag: "HS-002", in: ["INT-01", "INT-02"] },
      ],
      machines: ["EQ-06"],
    })
  })

  it.each(["condition", "action", "failSafe"])(
    "reads the %s of an interlock",
    (column) => {
      const p51 = {
        [INTERLOCKS]: [{ id: "INT-01", [column]: "Close ZV-900" }],
      }

      expect(savedOrphans(complete, p51).named).toEqual([
        { tag: "ZV-900", in: ["INT-01"] },
      ])
    }
  )

  it("takes the texts of a later screen too", () => {
    expect(
      savedOrphans(complete, controls, [{ name: "HAZ-01", text: "LT-900" }])
        .named
    ).toEqual([{ tag: "LT-900", in: ["HAZ-01"] }])
  })
})

describe("wrong answers", () => {
  const said = (payload: JsonObject) =>
    typedProblems(INSTRUMENT_PID, payload, instrumentPid).filter(
      // The picks belong to other screens, whose rows are not in the definition.
      ({ message }) => !message.includes("is not one of the options")
    )

  it("are none in the complete answers", () => {
    expect(said(complete)).toEqual([])
  })

  it.each<[string, number, JsonObject, string, string]>([
    [
      INSTRUMENTS,
      7,
      { tag: "Dryer probe" },
      "tag",
      "Write the tag as letters, a hyphen and a number, such as PT-101.",
    ],
    [
      INSTRUMENTS,
      7,
      { ipRating: "65" },
      "ipRating",
      "Write the rating as IP and two digits, such as IP65.",
    ],
    [
      INSTRUMENTS,
      7,
      { ipRating: "IP65AB" },
      "ipRating",
      "Write the rating as IP and two digits, such as IP65.",
    ],
    [
      SHEETS,
      1,
      { tags: "PT-501, PUMP, valve" },
      "tags",
      "Not a tag: PUMP, valve. Write tags such as PT-101, separated by commas.",
    ],
    [
      CHANNELS,
      0,
      { chosen: 12.5 },
      "chosen",
      "Enter a whole number, 0 or more.",
    ],
    [CHANNELS, 0, { chosen: -1 }, "chosen", "Enter a whole number, 0 or more."],
    [
      CHANNELS,
      0,
      { chosen: null },
      "chosen",
      "Enter the channels of the module.",
    ],
    [CHANNELS, 0, { module: "" }, "module", "Write the module."],
  ])("in %s, row %i: %j", (field, row, cells, column, message) => {
    expect(said(withRow(field, row, cells))).toEqual([
      { field, row, column, message },
    ])
  })

  it("take IP69K and no channel", () => {
    expect(said(withRow(INSTRUMENTS, 0, { ipRating: "IP69K" }))).toEqual([])
    expect(said(withRow(CHANNELS, 0, { chosen: 0 }))).toEqual([])
  })

  it("say of one tag in two rows which they are, whatever the capitals", () => {
    expect(said(withRow(INSTRUMENTS, 1, { tag: "pt-101" }))).toEqual([
      expect.objectContaining({
        row: 0,
        column: "tag",
        message: "Instrument INS-01: the same ISA Tag as Instrument INS-02",
      }),
      expect.objectContaining({ row: 1, column: "tag" }),
    ])
  })

  it("keep quiet about rows nobody has written in", () => {
    const empty: JsonObject = {
      [INSTRUMENTS]: Array.from({ length: 12 }, () => ({ plcSync: "No" })),
      [SHEETS]: [{}],
      [CHANNELS]: Array.from({ length: 4 }, () => ({ ups: "No" })),
    }

    expect(said(empty)).toEqual([])
    expect(live(empty)).toMatchObject({
      tagsOnSheets: "-",
      plcSynced: "-",
      activeChannels: "0",
      spareChannels: "-",
      orphansOnNoSheet: "None",
    })
    expect(tableOf(live(empty), INSTRUMENTS)[0]).toEqual({
      onSheets: "-",
      inPid: "-",
    })
  })

  it("say how many rows are needed", () => {
    expect(
      said({
        ...complete,
        [INSTRUMENTS]: tableOf(complete, INSTRUMENTS).slice(0, 11),
      })
    ).toContainEqual({ field: INSTRUMENTS, message: "Add at least 12 rows." })
  })
})

describe("CHK-03", () => {
  it("passes on the sample and the complete answers", () => {
    expect(check("CHK-03", sample)).toEqual({
      found: "12 of 12, 8 of 8 variables measured",
    })
    expect(check("CHK-03", complete).problem).toBeUndefined()
  })

  it.each<[string, JsonObject]>([
    ["no description", { description: "" }],
    ["no I/O type", { ioType: null }],
    ["a wrong tag", { tag: "Probe" }],
    ["a wrong rating", { ipRating: "65" }],
    ["the tag of another row", { tag: "PT-101" }],
    ["a machine that is gone", { machines: "EQ-99" }],
    ["a variable that is gone", { measures: "CTL-99" }],
  ])("names an instrument with %s", (_, cells) => {
    expect(check("CHK-03", withRow(INSTRUMENTS, 3, cells)).problem).toContain(
      "INS-04"
    )
  })

  it("says each reason after the other, too few rows first", () => {
    const short = withRow(
      INSTRUMENTS,
      7,
      { plcSync: "No" },
      withRow(
        INSTRUMENTS,
        3,
        { signal: "" },
        withRow(
          INSTRUMENTS,
          8,
          { measures: "" },
          withoutRow(INSTRUMENTS, 11, sample)
        )
      )
    )

    expect(check("CHK-03", short)).toEqual({
      found: "9 of 11, 7 of 8 variables measured",
      problem:
        "Only 11 of 12 instruments. Not complete: INS-04. Not in the PLC: TT-701. No instrument measures: CTL-06.",
    })
  })

  it("asks for an instrument for a new variable", () => {
    const p51 = {
      ...controls,
      [VARIABLES]: [
        ...tableOf(controls, VARIABLES),
        { id: "CTL-09", variable: "Level" },
      ],
    }

    expect(check("CHK-03", complete, { p51 }).problem).toBe(
      "No instrument measures: CTL-09."
    )
  })
})

describe("CHK-04", () => {
  it("passes on the sample", () => {
    expect(check("CHK-04", sample)).toEqual({
      found: "2 sheets, 10 of 10 machines",
    })
  })

  it("asks for a sheet", () => {
    expect(check("CHK-04", { ...complete, [SHEETS]: [] }).problem).toMatch(
      /^Add at least 1 P&ID sheet\. On no P&ID: EQ-01, EQ-02, EQ-03, EQ-04, EQ-05 and 5 more\.$/
    )
  })

  it("names a sheet without its drawing, and a machine on none", () => {
    expect(check("CHK-04", withRow(SHEETS, 1, { drawing: null })).problem).toBe(
      "Not complete: PID-02."
    )
    expect(check("CHK-04", withRow(SHEETS, 1, { tags: "PUMP" })).problem).toBe(
      "Not complete: PID-02."
    )

    const without = withRow(SHEETS, 1, {
      machines: "EQ-04, EQ-05, EQ-07, EQ-08, EQ-09, EQ-10",
    })

    expect(check("CHK-04", without)).toEqual({
      found: "2 sheets, 9 of 10 machines",
      problem: "On no P&ID: EQ-06.",
    })
    expect(live(without).machinesOnNoSheet).toBe("EQ-06")
  })
})

describe("CHK-05", () => {
  it("passes once every tag is where it must be", () => {
    expect(check("CHK-05", complete)).toEqual({ found: "0 do not match" })
  })

  it("fails on the sample, which the sheet passes", () => {
    expect(check("CHK-05", sample)).toEqual({
      found: "4 do not match",
      problem:
        "Named, but not in the index: IT-401 (INT-03), HS-002 (INT-04), HS-003 (INT-04), HS-004 (INT-04).",
    })
  })

  it("names each kind", () => {
    const wrong = withRow(SHEETS, 1, {
      tags: "PT-501, TT-701, TT-702, PDT-702, XV-701, HS-001..004, FT-102",
    })

    expect(check("CHK-05", wrong)).toEqual({
      found: "2 do not match",
      problem: "On no P&ID: WT-501. On a P&ID, not in the index: FT-102.",
    })
  })

  it("needs an instrument", () => {
    expect(check("CHK-05", undefined, { p51: {} }).problem).toBe(
      "Add at least 1 instrument."
    )
  })
})

describe("CHK-06", () => {
  it("passes on the sample", () => {
    expect(check("CHK-06", sample)).toEqual({ found: "12 active, 40 spare" })
  })

  it("names the types that are short, and those with no backup", () => {
    expect(
      check(
        "CHK-06",
        withRow(
          CHANNELS,
          3,
          { ups: "No" },
          withRow(CHANNELS, 0, { chosen: 10 }, sample)
        )
      ).problem
    ).toBe("Not enough channels: AI. No backup power: DO.")
  })

  it("reads the project's limit", () => {
    const run = { limits: limitsAt(100) }

    expect(check("CHK-06", sample, run).problem).toBe(
      "Not enough channels: AI."
    )
    expect(channelRowsOf(sample, run.limits)[0]!.needed).toBe(18)
  })

  it("passes over a type in no use, and needs one that is", () => {
    const noOutput = withRow(
      CHANNELS,
      1,
      { module: null, chosen: null, ups: "No" },
      withoutRow(INSTRUMENTS, 4)
    )

    expect(check("CHK-06", noOutput).problem).toBeUndefined()
    expect(check("CHK-06").problem).toBe("No channel is active.")
  })
})

describe("for later phases", () => {
  it("gives the instruments and the sheets from the saved answers", () => {
    expect(instrumentsOf(sample, controls)[9]).toEqual({
      id: "INS-10",
      tag: "PDT-702",
      description: "Cyclone & Baghouse Differential Press.",
      machines: ["EQ-09"],
      measures: ["CTL-07", "CTL-08"],
      range: "0–5 kPa",
      signal: "4–20 mA",
      ioType: "AI",
      ipRating: "IP65",
      isComplete: true,
      isSynced: true,
    })
    expect(pidSheetsOf(sample)[0]).toMatchObject({
      id: "PID-01",
      machines: ["EQ-01", "EQ-02", "EQ-03"],
      isComplete: true,
    })
    expect(instrumentsOf(undefined, undefined)).toEqual([])
  })
})

describe("the definition", () => {
  it("links only to fields that exist", () => {
    expect(brokenInheritedLinks([...registeredTools])).toEqual([])
    expect(brokenIdPicks([...registeredTools])).toEqual([])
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
  ])("the screen is in %s: %s", async (environment, isThere) => {
    vi.resetModules()
    vi.stubEnv("NODE_ENV", environment)

    const now = await import("@/lib/tools")

    expect(now.registeredTools.some(({ id }) => id === "03E-P5.2")).toBe(
      isThere
    )
  })
})
