import type { JsonObject } from "@imhogen/engine/db/schema"
import { tableProblems } from "@imhogen/engine/fields/own-rows"
import {
  withGivenIds,
  withoutLastNumbers,
} from "@imhogen/engine/records/kept-ids"
import { validateRecord } from "@imhogen/engine/records/validate"
import { getTool } from "@imhogen/engine/tools/registry"
import { afterEach, describe, expect, it, vi } from "vitest"
import { z } from "zod"

import { gateOf } from "@/lib/gates"
import { limitedRowProblems, withLimitedRows } from "@/lib/limited-rows"
import { liveValues, problemsIn } from "@/lib/live-values"
import {
  limitFieldsOf,
  limitsOfRoute,
  startingLimits,
} from "@/lib/project-limits"
import {
  DATA_REPORT,
  FIELD_LOG,
  INSTRUMENT_LOG,
  INVESTIGATION_PLAN,
  SOURCE_LOG,
} from "@/lib/tool-id"
import "@/lib/tools"
import { typedProblems } from "@/lib/typed-problems"
import {
  sampleParameters,
  sampleReadings,
} from "@/scripts/db/seed-field-readings"
import {
  sampleInstruments,
  samplePlan,
  sampleSources,
} from "@/scripts/db/seed-investigation"

const rowsOf = z.array(z.record(z.string(), z.json()))

type Rows = z.output<typeof rowsOf>

type Phase = Record<string, JsonObject>

// The five screens as they are saved, with the IDs the app gives.
const SAMPLE: Phase = Object.fromEntries(
  (
    [
      [INVESTIGATION_PLAN, samplePlan],
      [SOURCE_LOG, sampleSources],
      [INSTRUMENT_LOG, sampleInstruments],
      [FIELD_LOG, sampleReadings],
      [DATA_REPORT, sampleParameters],
    ] as const
  ).map(([toolId, values]) => [toolId, withGivenIds(toolId, undefined, values)])
)

const screenOf = {
  objectives: INVESTIGATION_PLAN,
  protocols: INVESTIGATION_PLAN,
  sources: SOURCE_LOG,
  limitations: SOURCE_LOG,
  instruments: INSTRUMENT_LOG,
} as const

type Table = keyof typeof screenOf

const withRows = (phase: Phase, table: Table, change: (rows: Rows) => Rows) => {
  const toolId = screenOf[table]

  return {
    ...phase,
    [toolId]: {
      ...phase[toolId],
      [table]: change(rowsOf.parse(phase[toolId]![table])),
    },
  }
}

const withCell = (table: Table, id: string, cell: JsonObject, phase = SAMPLE) =>
  withRows(phase, table, (rows) =>
    rows.map((row) => (row.id === id ? { ...row, ...cell } : row))
  )

const without = (table: Table, id: string) =>
  withRows(SAMPLE, table, (rows) => rows.filter((row) => row.id !== id))

const withReportDate = (reportDate: string) => ({
  ...SAMPLE,
  [INSTRUMENT_LOG]: { ...SAMPLE[INSTRUMENT_LOG], reportDate },
})

const shown = (toolId: string, phase = SAMPLE) =>
  liveValues(toolId, phase[toolId]!, {
    records: phase,
    limits: startingLimits,
  })!

// The app's cells of one row.
const rowIn = (table: Table, id: string, phase = SAMPLE) =>
  rowsOf
    .parse(shown(screenOf[table], phase)[table])
    .find((row) => row.id === id)

const run = (id: string, phase: Phase = SAMPLE, limits = startingLimits) =>
  gateOf("04B")
    .checks.find((each) => each.id === id)!
    .run({ records: phase, limits })

// A sixth certificate, for the analyzer calibrated again.
const NEW_CERTIFICATE = {
  id: "INS-06",
  name: "Halogen Moisture Analyzer (±0.05%)",
  certificate: "CAL-MST-2026-12",
  lastCal: "2026-12-10",
  interval: 180,
}

const expiredWith = (added?: JsonObject) => {
  const expired = withCell("instruments", "INS-03", {
    interval: 60,
    recalibratedAs: "INS-06",
  })

  return added
    ? withRows(expired, "instruments", (rows) => [...rows, added])
    : expired
}

const cut = (table: Table, count: number) =>
  withRows(SAMPLE, table, (rows) => rows.slice(0, count))

describe("P2.1 Investigation Plan", () => {
  it("is traced and cleared with the sample", () => {
    expect(shown(INVESTIGATION_PLAN)).toMatchObject({
      tracedObjectives: "5 of 5",
      clearedProtocols: "4 of 4",
      objectives: Array.from({ length: 5 }, () => ({ trace: "Traced" })),
      protocols: Array.from({ length: 4 }, () => ({ gate: "Cleared" })),
    })
  })

  it.each([
    ["the plan is not locked", { locked: "No" }, "Not settled yet: INV-03."],
    [
      "a cell is empty",
      { frequency: " " },
      "Only 4 of 5 objectives are complete.",
    ],
    [
      "nothing is picked of the first phase",
      { answers: "" },
      "Only 4 of 5 objectives are complete.",
    ],
    [
      "no instrument is picked",
      { instruments: "" },
      "Only 4 of 5 objectives are complete.",
    ],
    [
      "a picked instrument is not there",
      { instruments: "INS-03, INS-09" },
      "Only 4 of 5 objectives are complete.",
    ],
  ])("says Incomplete when %s", (_case, cell, problem) => {
    const phase = withCell("objectives", "INV-03", cell)

    expect(rowIn("objectives", "INV-03", phase)).toMatchObject({
      trace: "Incomplete",
    })
    expect(shown(INVESTIGATION_PLAN, phase)).toMatchObject({
      tracedObjectives: "4 of 5",
    })
    expect(run("CHK-01", phase).problem).toBe(problem)
  })

  it("takes any pick of the first phase, whose records no check sees", () => {
    expect(
      rowIn(
        "objectives",
        "INV-01",
        withCell("objectives", "INV-01", { answers: "RQ-99" })
      )
    ).toMatchObject({ trace: "Traced" })
  })

  it.each([
    ["safety is not cleared", { cleared: "No" }, "Not settled yet: PRT-02."],
    [
      "the gear is not written",
      { safety: "" },
      "Only 3 of 4 protocols are complete.",
    ],
    ["nobody leads it", { lead: "" }, "Only 3 of 4 protocols are complete."],
  ])("says Hold when %s", (_case, cell, problem) => {
    const phase = withCell("protocols", "PRT-02", cell)

    expect(rowIn("protocols", "PRT-02", phase)).toMatchObject({ gate: "Hold" })
    expect(shown(INVESTIGATION_PLAN, phase)).toMatchObject({
      clearedProtocols: "3 of 4",
    })
    expect(run("CHK-01", phase).problem).toBe(problem)
  })

  it("leaves the picks of a removed instrument incomplete", () => {
    const phase = without("instruments", "INS-02")

    expect(shown(INVESTIGATION_PLAN, phase)).toMatchObject({
      tracedObjectives: "3 of 5",
    })
    expect(run("CHK-01", phase).problem).toBe(
      "Only 3 of 5 objectives are complete."
    )
  })
})

describe("P2.2 Source & Gap Log", () => {
  it("has one source excluded in the sample, and all verified", () => {
    expect(shown(SOURCE_LOG)).toMatchObject({
      verifiedSources: "5 of 5",
      acceptedSources: "4",
      excludedSources: "1",
      closedLimitations: "4 of 4",
    })
    expect(rowIn("sources", "SRC-04")).toMatchObject({ audit: "Excluded" })
    expect(rowIn("sources", "SRC-01")).toMatchObject({ audit: "Accepted" })
  })

  it("counts an unverified source, and judges none that is not finished", () => {
    const unverified = withCell("sources", "SRC-01", { verified: "No" })
    const unfinished = withCell("sources", "SRC-01", { origin: "" })

    expect(rowIn("sources", "SRC-01", unverified)).toMatchObject({
      audit: "Excluded",
    })
    expect(shown(SOURCE_LOG, unverified)).toMatchObject({
      verifiedSources: "4 of 5",
      acceptedSources: "3",
      excludedSources: "2",
    })
    expect(rowIn("sources", "SRC-01", unfinished)).toMatchObject({ audit: "-" })
    expect(shown(SOURCE_LOG, unfinished)).toMatchObject({
      verifiedSources: "4 of 5",
      acceptedSources: "3",
      excludedSources: "1",
    })
  })

  it.each([
    ["it is Open", { status: "Open" }],
    ["it has no evidence class", { evidence: "" }],
  ])("keeps a limitation Open when %s", (_case, cell) => {
    const phase = withCell("limitations", "LIM-04", cell)

    expect(rowIn("limitations", "LIM-04", phase)).toMatchObject({
      check: "Open",
    })
    expect(rowIn("limitations", "LIM-03", phase)).toMatchObject({
      check: "Resolved",
    })
    expect(shown(SOURCE_LOG, phase)).toMatchObject({
      closedLimitations: "3 of 4",
    })
  })
})

describe("P2.3 Instrument & Cal Log", () => {
  it("counts the days of each row from its own date, not the sheet's 272 five times", () => {
    expect(
      rowsOf
        .parse(shown(INSTRUMENT_LOG).instruments)
        .map(({ id, nextDue, daysLeft, status }) => [
          id,
          nextDue,
          daysLeft,
          status,
        ])
    ).toEqual([
      ["INS-01", "2027-09-15", "272", "VALID — DEPLOY"],
      ["INS-02", "2027-08-10", "236", "VALID — DEPLOY"],
      ["INS-03", "2027-03-30", "103", "VALID — DEPLOY"],
      ["INS-04", "2027-07-20", "215", "VALID — DEPLOY"],
      ["INS-05", "2027-11-01", "319", "VALID — DEPLOY"],
    ])
    expect(shown(INSTRUMENT_LOG)).toMatchObject({
      validInstruments: "5",
      expiredInstruments: "0",
    })
  })

  it("holds on the last day, and expires after it", () => {
    expect(
      rowIn(
        "instruments",
        "INS-03",
        withCell("instruments", "INS-03", { interval: 77 })
      )
    ).toMatchObject({
      nextDue: "2026-12-17",
      daysLeft: "0",
      status: "VALID — DEPLOY",
    })

    const expired = withCell("instruments", "INS-03", { interval: 60 })

    expect(rowIn("instruments", "INS-03", expired)).toMatchObject({
      nextDue: "2026-11-30",
      daysLeft: "-17",
      status: "EXPIRED — DO NOT DEPLOY",
    })
    expect(shown(INSTRUMENT_LOG, expired)).toMatchObject({
      validInstruments: "4",
      expiredInstruments: "1",
    })
  })

  it("is replaced only by a certificate that is valid", () => {
    const status = (phase: Phase) =>
      rowIn("instruments", "INS-03", phase)!.status

    const passed = expiredWith(NEW_CERTIFICATE)

    expect(status(passed)).toBe("REPLACED")
    expect(run("CHK-03", passed)).toEqual({ found: "5 valid, 0 expired" })

    for (const phase of [
      expiredWith(),
      expiredWith({ ...NEW_CERTIFICATE, interval: 2 }),
      expiredWith({ ...NEW_CERTIFICATE, certificate: "" }),
    ]) {
      expect(status(phase)).toBe("EXPIRED — DO NOT DEPLOY")
    }

    // One that names itself, and two that name each other.
    expect(
      status(
        withCell("instruments", "INS-03", {
          interval: 60,
          recalibratedAs: "INS-03",
        })
      )
    ).toBe("EXPIRED — DO NOT DEPLOY")

    const both = withCell(
      "instruments",
      "INS-03",
      { interval: 60, recalibratedAs: "INS-04" },
      withCell("instruments", "INS-04", {
        interval: 60,
        recalibratedAs: "INS-03",
      })
    )

    expect(shown(INSTRUMENT_LOG, both)).toMatchObject({
      expiredInstruments: "2",
    })
  })

  it("says nothing of a row without a report date, or one that is not finished", () => {
    expect(rowIn("instruments", "INS-01", withReportDate(""))).toMatchObject({
      nextDue: "2027-09-15",
      daysLeft: null,
      status: "-",
    })
    expect(
      rowIn(
        "instruments",
        "INS-01",
        withCell("instruments", "INS-01", { certificate: "" })
      )
    ).toMatchObject({ daysLeft: "272", status: "-" })
  })

  const wrong = (phase: Phase) =>
    typedProblems(
      INSTRUMENT_LOG,
      phase[INSTRUMENT_LOG]!,
      getTool(INSTRUMENT_LOG)!
    )

  it.each([0, -5, 2.5, 1e12])(
    "refuses an interval of %s, and judges the row no more",
    (interval) => {
      const phase = withCell("instruments", "INS-03", { interval })

      expect(wrong(phase)).toEqual([
        {
          field: "instruments",
          row: 2,
          column: "interval",
          message: "Enter a whole number of days above 0.",
        },
      ])
      expect(rowIn("instruments", "INS-03", phase)).toMatchObject({
        status: "-",
      })
      expect(run("CHK-03", phase).problem).toBe("Not complete yet: INS-03.")
    }
  )

  it("refuses a calibration after the report date, beside a wrong interval", () => {
    const late = withCell("instruments", "INS-03", {
      lastCal: "2026-12-18",
      interval: 0,
    })

    expect(wrong(late).map(({ column, message }) => [column, message])).toEqual(
      [
        ["lastCal", "This is after the report date."],
        ["interval", "Enter a whole number of days above 0."],
      ]
    )
    // On the day itself it counts.
    expect(
      wrong(withCell("instruments", "INS-03", { lastCal: "2026-12-17" }))
    ).toEqual([])
  })

  it("says nothing about a row nobody has written in", () => {
    const empty = withRows(SAMPLE, "instruments", (rows) => [
      ...rows,
      { id: "INS-06" },
    ])

    expect(wrong(empty)).toEqual([])
    expect(problemsIn(INSTRUMENT_LOG, {})).toEqual([])
  })

  it("says that a picked certificate was removed", () => {
    expect(wrong(expiredWith())).toEqual([
      {
        field: "instruments",
        row: 2,
        column: "recalibratedAs",
        message: "INS-06 is not one of the options",
      },
    ])
  })
})

describe("the checks", () => {
  it("pass with the sample, and say what they found and need", () => {
    const { checks } = gateOf("04B")

    expect(checks.map(({ id }) => run(id))).toEqual([
      { found: "5 of 5 objectives, 4 of 4 protocols" },
      { found: "5 of 5 sources, 4 of 4 limitations" },
      { found: "5 valid, 0 expired" },
      { found: "8 verified, 0 flags open, 0 estimates" },
      { found: "5 of 5 parameters, 8 samples" },
    ])
    expect(checks.map(({ needed }) => needed(startingLimits))).toEqual([
      "At least 5 objectives, 4 protocols",
      "At least 5 sources, 4 limitations",
      "At least 4 valid, 0 expired",
      "At least 6 verified, 0 flags open",
      "At least 5 parameters, all Verified",
    ])
  })

  it.each<[string, Table, number, string]>([
    ["CHK-01", "objectives", 4, "Only 4 of 5 objectives are complete."],
    ["CHK-01", "protocols", 3, "Only 3 of 4 protocols are complete."],
    ["CHK-02", "sources", 4, "Only 4 of 5 sources are complete."],
    ["CHK-02", "limitations", 3, "Only 3 of 4 limitations are complete."],
    ["CHK-03", "instruments", 3, "Only 3 of 4 instruments are valid."],
  ])("%s says when there are too few %s", (id, table, count, says) => {
    expect(run(id, cut(table, count)).problem).toBe(says)
  })

  it("name what is not settled, in both tables", () => {
    expect(
      run(
        "CHK-01",
        withCell(
          "objectives",
          "INV-03",
          { locked: "No" },
          withCell("protocols", "PRT-02", { cleared: "No" })
        )
      ).problem
    ).toBe("Not settled yet: INV-03, PRT-02.")
    expect(
      run(
        "CHK-02",
        withCell(
          "sources",
          "SRC-02",
          { verified: "No" },
          withCell("limitations", "LIM-04", { status: "Open" })
        )
      ).problem
    ).toBe("Not settled yet: SRC-02, LIM-04.")
  })

  it("CHK-03 says the first thing to do", () => {
    const expired = withCell("instruments", "INS-03", { interval: 60 })

    const unfinished = withCell("instruments", "INS-04", { name: "" }, expired)

    expect(run("CHK-03", withReportDate("")).problem).toBe(
      "Fill in the report date."
    )
    expect(run("CHK-03", unfinished)).toEqual({
      found: "3 valid, 1 expired",
      problem: "Calibration expired: INS-03. Recalibrate it, or remove it.",
    })
    expect(
      run("CHK-03", withCell("instruments", "INS-05", { interval: 1 }, expired))
        .problem
    ).toBe(
      "Calibration expired: INS-03, INS-05. Recalibrate them, or remove them."
    )
    expect(
      run("CHK-03", withCell("instruments", "INS-04", { name: "" })).problem
    ).toBe("Not complete yet: INS-04.")
    expect(
      run("CHK-03", SAMPLE, {
        ...startingLimits,
        min_calibrated_instruments: 6,
      }).problem
    ).toBe("Only 5 of 6 instruments are valid.")
  })

  it("fail on screens nobody started", () => {
    expect(gateOf("04B").checks.map(({ id }) => run(id, {}).problem)).toEqual([
      "Only 0 of 5 objectives are complete.",
      "Only 0 of 5 sources are complete.",
      "Fill in the report date.",
      "Only 0 of 6 readings are verified.",
      "Only 0 of 5 parameters are complete.",
    ])
  })
})

describe("the three screens", () => {
  const errorsOf = (toolId: string, payload: JsonObject) => {
    const checked = validateRecord(
      toolId,
      withoutLastNumbers(toolId, payload),
      { forSubmit: true }
    )

    return checked.ok ? [] : checked.errors
  }

  it.each<[Table, number, number]>([
    ["objectives", 5, 6],
    ["protocols", 4, 6],
    ["sources", 5, 6],
    ["limitations", 4, 6],
    ["instruments", 4, 4],
  ])("ask for every typed cell of %s", (table, least, asked) => {
    const toolId = screenOf[table]

    expect(errorsOf(toolId, SAMPLE[toolId]!)).toEqual([])

    const empty = withRows(SAMPLE, table, (rows) =>
      rows.map(({ id }) => ({ id: id! }))
    )

    expect(
      errorsOf(toolId, empty[toolId]!).filter(
        ({ field, row }) => field === table && row === 0
      )
    ).toHaveLength(asked)

    const field = getTool(toolId)!.fields.find(({ key }) => key === table)

    expect(field).toMatchObject({ startsWithRow: least })
  })

  it.each<[Table, number]>([
    ["objectives", 5],
    ["protocols", 4],
    ["sources", 5],
    ["limitations", 4],
    ["instruments", 4],
  ])("ask for the least number of %s", (table, least) => {
    const toolId = screenOf[table]

    expect(
      tableProblems(
        withLimitedRows(getTool(toolId)!, startingLimits).fields,
        cut(table, least - 1)[toolId]!
      )
    ).toContainEqual({ field: table, message: `Add at least ${least} rows.` })
  })

  it("ask for as many instruments as the limit says", () => {
    const limits = { ...startingLimits, min_calibrated_instruments: 6 }

    expect(
      limitedRowProblems(INSTRUMENT_LOG, SAMPLE[INSTRUMENT_LOG]!, limits)
    ).toEqual([{ field: "instruments", message: "Add at least 6 rows." }])
  })

  it("refuse a date in the future", () => {
    const future = {
      ...withCell("instruments", "INS-01", { lastCal: "2999-01-01" })[
        INSTRUMENT_LOG
      ],
      reportDate: "2999-01-01",
    }

    expect(errorsOf(INSTRUMENT_LOG, future)).toMatchObject([
      { field: "reportDate", message: "The date can't be in the future" },
      { row: 0, column: "lastCal", message: "The date can't be in the future" },
    ])
  })

  it("name each totals box after its table on screens with two tables", () => {
    const sectionsOf = (toolId: string) => [
      ...new Set(
        getTool(toolId)!
          .fields.filter(({ section }) => section !== undefined)
          .map(({ section }) => section)
      ),
    ]

    expect(sectionsOf(INVESTIGATION_PLAN)).toEqual([
      "Investigation objectives totals",
      "Collection protocols totals",
    ])
    expect(sectionsOf(SOURCE_LOG)).toEqual([
      "Source audit totals",
      "Limitations totals",
    ])
  })

  it("start every Yes or No on No, a limitation on Open and its class on nothing", () => {
    const starts = [INVESTIGATION_PLAN, SOURCE_LOG].flatMap((toolId) =>
      getTool(toolId)!.fields.flatMap((field) =>
        field.type === "table"
          ? field.columns.flatMap((column) =>
              column.type === "select" &&
              !column.multiple &&
              !column.systemFilled
                ? [[column.label, column.startsAs]]
                : []
            )
          : []
      )
    )

    expect(starts).toEqual([
      ["Plan Locked?", "No"],
      ["Safety Cleared?", "No"],
      ["Verified?", "No"],
      ["Usable?", "No"],
      ["Evidence Class", undefined],
      ["Status", "Open"],
    ])
  })
})

describe("the gate RG-2 and its limits", () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.resetModules()
  })

  it("has five release rows, and what each role signs for", () => {
    expect(gateOf("04B")).toMatchObject({
      releases: [
        {
          id: "REL-01",
          deliverable: "P2.1 Investigation Plan & Protocols",
          owner: "DE",
        },
        {
          id: "REL-02",
          deliverable: "P2.2 Legacy Source & Limitation Log",
          owner: "AN",
        },
        {
          id: "REL-03",
          deliverable: "P2.3 ISO 10012 Calibration Certificates",
          owner: "TE",
        },
        {
          id: "REL-04",
          deliverable: "P2.4 Field Log & Setup Photo Canvas",
          owner: "TE",
        },
        {
          id: "REL-05",
          deliverable: "P2.5 Technical Investigation Report",
          owner: "PL",
        },
      ],
      signsFor: {
        DE: "Plan, protocols and source audit",
        TE: "Calibration and field log",
        AN: "Dataset and its spread",
      },
    })
  })

  it("has two limits, and none for expired instruments", () => {
    expect(limitsOfRoute("AC-RD")).toContainEqual(
      expect.objectContaining({
        key: "min_calibrated_instruments",
        name: "Minimum calibrated instruments",
        rule: "at_least",
        startsOn: 4,
      })
    )
    expect(gateOf("04B").checks.flatMap(({ limits }) => limits)).toEqual([
      "min_calibrated_instruments",
      "min_field_readings",
    ])

    const typed = (value: string) =>
      limitFieldsOf("min_calibrated_instruments").safeParse({
        value,
        reason: "Agreed",
      })

    expect(typed("50").data?.value).toBe(50)

    for (const value of ["0", "51", "4.5"]) {
      expect(typed(value).error?.issues[0]?.message).toBe(
        "Enter a whole number from 1 to 50."
      )
    }
  })

  it("is in production, with its five screens", async () => {
    vi.resetModules()
    vi.stubEnv("NODE_ENV", "production")

    const { gateOf: gateIn } = await import("@/lib/gates")
    const { registeredTools } = await import("@/lib/tools")
    const { workbookTools } = await import("@/server/workbook-tools")

    const ids = ["04B-P2.1", "04B-P2.2", "04B-P2.3", "04B-P2.4", "04B-P2.5"]

    expect(gateIn("04B").checks).toHaveLength(5)
    expect(gateIn("04B").releases).toHaveLength(5)
    expect(
      registeredTools.flatMap(({ id, workbook }) =>
        workbook === "04B" ? [id] : []
      )
    ).toEqual(ids)
    expect(workbookTools["04B"]).toEqual(ids)
  })
})
