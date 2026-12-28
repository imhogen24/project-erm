import type { JsonObject } from "@imhogen/engine/db/schema"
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
import { SEARCH_STRATEGY, SOURCE_SCREENING } from "@/lib/tool-id"
import "@/lib/tools"
import { typedProblems } from "@/lib/typed-problems"
import { sampleScreening, sampleSearch } from "@/scripts/db/seed-literature"

const rowsOf = z.array(z.record(z.string(), z.json()))

type Phase = Record<string, JsonObject>

// The two screens as they are saved, with the IDs the app gives.
const SAMPLE = {
  [SEARCH_STRATEGY]: withGivenIds(SEARCH_STRATEGY, undefined, sampleSearch),
  [SOURCE_SCREENING]: withGivenIds(
    SOURCE_SCREENING,
    undefined,
    sampleScreening
  ),
} satisfies Phase

const screenOf = {
  reviews: SEARCH_STRATEGY,
  searches: SEARCH_STRATEGY,
  sources: SOURCE_SCREENING,
} as const

type Table = keyof typeof screenOf

type Change = (phase: Phase) => Phase

const withRows =
  (
    table: Table,
    change: (rows: z.output<typeof rowsOf>) => JsonObject[]
  ): Change =>
  (phase) => {
    const toolId = screenOf[table]

    return {
      ...phase,
      [toolId]: {
        ...phase[toolId],
        [table]: change(rowsOf.parse(phase[toolId]![table])),
      },
    }
  }

const cell = (table: Table, id: string, change: JsonObject) =>
  withRows(table, (rows) =>
    rows.map((row) => (row.id === id ? { ...row, ...change } : row))
  )

const without = (table: Table, ...ids: string[]) =>
  withRows(table, (rows) => rows.filter(({ id }) => !ids.includes(String(id))))

const dropped =
  (value: number | null): Change =>
  (phase) => ({
    ...phase,
    [SOURCE_SCREENING]: { ...phase[SOURCE_SCREENING], droppedUnlisted: value },
  })

const after = (...changes: Change[]) =>
  changes.reduce<Phase>((phase, change) => change(phase), SAMPLE)

const shown = (
  toolId: string,
  phase: Phase = SAMPLE,
  limits = startingLimits
) => liveValues(toolId, phase[toolId]!, { records: phase, limits })!

const rowIn = (table: Table, id: string, phase: Phase = SAMPLE) =>
  rowsOf
    .parse(shown(screenOf[table], phase)[table])
    .find((row) => row.id === id)

const funnel = (phase: Phase = SAMPLE, limits = startingLimits) =>
  rowsOf.parse(shown(SOURCE_SCREENING, phase, limits).funnel)

const unaccounted = (phase: Phase = SAMPLE) =>
  shown(SOURCE_SCREENING, phase).unaccounted

const run = (id: string, phase: Phase = SAMPLE, limits = startingLimits) =>
  gateOf("04C")
    .checks.find((each) => each.id === id)!
    .run({ records: phase, limits })

const messagesOn = (toolId: string, phase: Phase) =>
  problemsIn(toolId, phase[toolId]!, {
    records: phase,
    limits: startingLimits,
  }).map(({ row, column, message }) => [row, column, message])

const NOT_A_COUNT = "Enter a whole number of 0 or more."

const TOO_MANY = "This is more than the records found."

describe("P3.1, the searches", () => {
  it("shows the counts of the sheet", () => {
    expect(
      ["QRY-01", "QRY-02", "QRY-03", "QRY-04", "QRY-05"].map(
        (id) => rowIn("searches", id)?.net
      )
    ).toEqual(["42", "28", "19", "10", "10"])
    expect(shown(SEARCH_STRATEGY)).toMatchObject({
      lockedReviews: "4 of 4",
      executedSearches: "5 of 5",
      totalRecords: "134",
      duplicateRecords: "25",
      uniqueRecords: "109",
    })
  })

  it.each(["Planned", "Pending"])(
    "leaves a search that is %s out of the totals",
    (status) => {
      expect(
        shown(SEARCH_STRATEGY, after(cell("searches", "QRY-05", { status })))
      ).toMatchObject({
        executedSearches: "4 of 5",
        totalRecords: "120",
        duplicateRecords: "21",
        uniqueRecords: "99",
      })
    }
  )

  it("leaves an unfinished search out, though it says Executed", () => {
    expect(
      shown(
        SEARCH_STRATEGY,
        after(cell("searches", "QRY-05", { filters: " " }))
      )
    ).toMatchObject({ executedSearches: "4 of 5", uniqueRecords: "99" })
  })

  it.each([
    [{ found: null }, []],
    [{ duplicates: null }, []],
    [{ found: 48.5 }, [[0, "found", NOT_A_COUNT]]],
    [{ found: -1 }, [[0, "found", NOT_A_COUNT]]],
    [{ duplicates: -6 }, [[0, "duplicates", NOT_A_COUNT]]],
    [{ duplicates: 2.5 }, [[0, "duplicates", NOT_A_COUNT]]],
    [{ duplicates: 50 }, [[0, "duplicates", TOO_MANY]]],
  ])("has no Net Unique for %j, and counts it nowhere", (change, says) => {
    const phase = after(cell("searches", "QRY-01", change))

    expect(rowIn("searches", "QRY-01", phase)?.net).toBe("-")
    expect(messagesOn(SEARCH_STRATEGY, phase)).toEqual(says)
    expect(shown(SEARCH_STRATEGY, phase)).toMatchObject({
      executedSearches: "4 of 5",
      totalRecords: "86",
      uniqueRecords: "67",
    })
  })

  it("takes 0, and as many duplicates as records", () => {
    for (const [found, duplicates, net] of [
      [0, 0, "0"],
      [48, 48, "0"],
      [48, 0, "48"],
    ] as const) {
      const phase = after(cell("searches", "QRY-01", { found, duplicates }))

      expect(rowIn("searches", "QRY-01", phase)?.net).toBe(net)
      expect(messagesOn(SEARCH_STRATEGY, phase)).toEqual([])
    }
  })

  it("says nothing on a new screen, and does not count its empty rows", () => {
    const phase = { [SEARCH_STRATEGY]: { reviews: [{}], searches: [{}, {}] } }

    expect(shown(SEARCH_STRATEGY, phase)).toMatchObject({
      lockedReviews: "0 of 1",
      executedSearches: "0 of 2",
      totalRecords: "0",
    })
    expect(messagesOn(SEARCH_STRATEGY, phase)).toEqual([])
  })
})

describe("P3.2, the register", () => {
  it.each([
    ["Included", {}, "Yes"],
    ["Excluded (Screen)", { reason: "Off topic" }, "No"],
    ["Excluded (Full)", { reason: "Off topic" }, "No"],
    ["Pending", {}, "-"],
    // Not finished without a reason.
    ["Excluded (Screen)", {}, "-"],
    ["Excluded (Full)", {}, "-"],
  ])("a source at %s with %j is included: %s", (stage, change, include) => {
    expect(
      rowIn(
        "sources",
        "LIT-01",
        after(cell("sources", "LIT-01", { stage, ...change }))
      )?.include
    ).toBe(include)
  })

  it("has no answer for an unfinished row, and counts the decided ones", () => {
    const phase = after(
      cell("sources", "LIT-01", { author: "" }),
      cell("sources", "LIT-05", { stage: "Pending" })
    )

    expect(rowIn("sources", "LIT-01", phase)?.include).toBe("-")
    expect(shown(SOURCE_SCREENING, phase).decidedSources).toBe("8 of 10")
    expect(shown(SOURCE_SCREENING).decidedSources).toBe("10 of 10")
  })

  it("counts neither of two sources with one title, and says so on both", () => {
    const phase = after(
      cell("sources", "LIT-02", {
        title:
          " pneumatic flash drying of cassava mash (J. Food Eng. 10.1016/j.jfe.2021)",
      })
    )

    const label = "Title & Identifier (DOI / Patent / Standard)"
    const tool = getTool(SOURCE_SCREENING)!

    expect(rowIn("sources", "LIT-01", phase)?.include).toBe("-")
    expect(rowIn("sources", "LIT-02", phase)?.include).toBe("-")
    expect(run("CHK-03", phase).problem).toBe(
      "Not complete yet: LIT-01, LIT-02."
    )
    expect(
      typedProblems(SOURCE_SCREENING, phase[SOURCE_SCREENING]!, tool)
        .filter(({ column }) => column === "title")
        .map(({ row, message }) => [row, message])
    ).toEqual([
      [0, `Source LIT-01: the same ${label} as Source LIT-02`],
      [1, `Source LIT-02: the same ${label} as Source LIT-01`],
    ])
  })

  it("asks for a reason only of an excluded source", () => {
    const wrongOn = (phase: Phase) =>
      validateRecord(
        SOURCE_SCREENING,
        withoutLastNumbers(SOURCE_SCREENING, phase[SOURCE_SCREENING]!),
        { forSubmit: true }
      )

    const asks = (phase: Phase) =>
      JSON.stringify(wrongOn(phase)).includes('"column":"reason"')

    expect(asks(SAMPLE)).toBe(false)
    expect(
      asks(after(cell("sources", "LIT-01", { stage: "Excluded (Full)" })))
    ).toBe(true)
  })

  it.each([-1, 2.5])("refuses %d dropped records", (value) => {
    const phase = after(dropped(value))

    expect(messagesOn(SOURCE_SCREENING, phase)).toEqual([
      [undefined, undefined, NOT_A_COUNT],
    ])
    expect(unaccounted(phase)).toBe("-")
    // Shown at the field as it is typed.
    expect(
      typedProblems(
        SOURCE_SCREENING,
        phase[SOURCE_SCREENING]!,
        getTool(SOURCE_SCREENING)!
      )
    ).toContainEqual({ field: "droppedUnlisted", message: NOT_A_COUNT })
  })
})

describe("the funnel", () => {
  it("has the four stages of the sample", () => {
    expect(funnel()).toEqual([
      {
        stage: "1. Identified",
        description: "Total records retrieved across all P3.1 searches",
        count: "134",
        share: "-",
        drop: "25",
        target: "50",
        compliance: "Pass",
      },
      {
        stage: "2. Deduplicated",
        description: "Unique records entering the title and abstract screen",
        count: "109",
        share: "100%",
        drop: "100",
        target: "50",
        compliance: "Pass",
      },
      {
        stage: "3. Full-Text Assessed",
        description: "Sources read in full",
        count: "9",
        share: "8.3%",
        drop: "1",
        target: "8",
        compliance: "Pass",
      },
      {
        stage: "4. Included in Synthesis",
        description: "Final sources feeding the evidence on P3.3",
        count: "8",
        share: "7.3%",
        drop: "0",
        target: "8",
        compliance: "Pass",
      },
    ])
  })

  it.each([
    ["the sample", [], "100", "9", "8", "0"],
    ["96 dropped", [dropped(96)], "97", "9", "8", "3"],
    ["101 dropped", [dropped(101)], "102", "9", "8", "-2"],
    [
      "LIT-09 read in full",
      [cell("sources", "LIT-09", { stage: "Excluded (Full)" })],
      "99",
      "10",
      "8",
      "0",
    ],
    [
      "LIT-05 pending",
      [cell("sources", "LIT-05", { stage: "Pending" })],
      "100",
      "9",
      "7",
      "0",
    ],
    [
      "QRY-05 planned",
      [cell("searches", "QRY-05", { status: "Planned" })],
      "100",
      "9",
      "8",
      "-10",
    ],
  ])("adds up with %s", (_case, changes, drop, full, included, left) => {
    const phase = after(...changes)
    const [, second, third, fourth] = funnel(phase)

    expect(second?.drop).toBe(drop)
    expect(third?.count).toBe(full)
    expect(fourth?.count).toBe(included)
    expect(fourth?.compliance).toBe(included === "7" ? "Low" : "Pass")
    expect(unaccounted(phase)).toBe(left)
  })

  it("has the share and the drop of a source that was read in full", () => {
    expect(
      funnel(after(cell("sources", "LIT-09", { stage: "Excluded (Full)" })))[2]
    ).toMatchObject({ count: "10", share: "9.2%", drop: "2" })
  })

  it("has the unique records of the saved searches", () => {
    expect(
      funnel(after(cell("searches", "QRY-05", { status: "Planned" }))).slice(
        0,
        2
      )
    ).toMatchObject([
      { count: "120", drop: "21" },
      { count: "99", share: "100%" },
    ])
  })

  it("follows the limits, at and above the count", () => {
    const at = { min_unique_records: 109, min_included_sources: 9 }
    const above = { min_unique_records: 110, min_included_sources: 10 }

    const says = (limits: typeof at) =>
      funnel(SAMPLE, { ...startingLimits, ...limits }).map(
        ({ target, compliance }) => [target, compliance]
      )

    expect(says(at)).toEqual([
      ["109", "Pass"],
      ["109", "Pass"],
      ["9", "Pass"],
      ["9", "Low"],
    ])
    expect(says(above)).toEqual([
      ["110", "Pass"],
      ["110", "Low"],
      ["10", "Low"],
      ["10", "Low"],
    ])
  })

  it("has no share without unique records", () => {
    const phase = { ...SAMPLE, [SEARCH_STRATEGY]: {} }

    expect(funnel(phase).map(({ share }) => share)).toEqual(Array(4).fill("-"))
    expect(funnel(phase)[0]).toMatchObject({ count: "0", compliance: "Low" })
  })

  it("does not guess the dropped records before they are typed", () => {
    expect(funnel(after(dropped(null)))[1]?.drop).toBe("-")
    expect(unaccounted(after(dropped(null)))).toBe("-")
  })
})

describe("CHK-01", () => {
  const found = (reviews: string, searches: string, unique: string) =>
    `${reviews} review limits, ${searches} searches, ${unique} unique records`

  it("passes with the sample", () => {
    expect(run("CHK-01")).toEqual({ found: found("4 of 4", "5 of 5", "109") })
    expect(gateOf("04C").checks[0]!.needed(startingLimits)).toBe(
      "At least 4 review limits, 4 searches, 50 unique records"
    )
  })

  it.each([
    [[without("reviews", "REV-04")], "Only 3 of 4 review limits are complete."],
    [
      [cell("reviews", "REV-02", { answers: "" })],
      "Only 3 of 4 review limits are complete.",
    ],
    [
      [without("searches", "QRY-04", "QRY-05")],
      "Only 3 of 4 searches are complete.",
    ],
    [
      [cell("reviews", "REV-02", { techOnly: "No" })],
      "Not settled yet: REV-02.",
    ],
    [
      [cell("reviews", "REV-03", { status: "Draft" })],
      "Not settled yet: REV-03.",
    ],
    [
      [cell("searches", "QRY-05", { status: "Planned" })],
      "Not settled yet: QRY-05.",
    ],
    [
      [cell("searches", "QRY-05", { duplicates: 15 })],
      "Not settled yet: QRY-05.",
    ],
    [
      [cell("searches", "QRY-05", { searchDate: "2999-01-01" })],
      "Not settled yet: QRY-05.",
    ],
    // Unique records are said last.
    [
      [
        cell("searches", "QRY-01", { found: 6 }),
        cell("searches", "QRY-02", { found: 11 }),
      ],
      "Only 42 of 50 unique records. Search more, or widen a search.",
    ],
    [
      [
        cell("searches", "QRY-01", { found: 6 }),
        cell("searches", "QRY-02", { found: 11, status: "Pending" }),
      ],
      "Not settled yet: QRY-02.",
    ],
  ])("fails (%#) with what to do", (changes, problem) => {
    expect(run("CHK-01", after(...changes)).problem).toBe(problem)
  })

  it("takes any pick, as it sees nothing of the first phase", () => {
    expect(
      run("CHK-01", after(cell("reviews", "REV-01", { answers: "RQ-99" })))
        .problem
    ).toBeUndefined()
  })

  it("follows its two limits", () => {
    const with_ = (limits: Partial<typeof startingLimits>) =>
      run("CHK-01", SAMPLE, { ...startingLimits, ...limits }).problem

    expect(with_({ min_searches: 5 })).toBeUndefined()
    expect(with_({ min_searches: 6 })).toBe(
      "Only 5 of 6 searches are complete."
    )
    expect(with_({ min_unique_records: 109 })).toBeUndefined()
    expect(with_({ min_unique_records: 110 })).toBe(
      "Only 109 of 110 unique records. Search more, or widen a search."
    )
  })
})

describe("CHK-02", () => {
  it("passes with the sample", () => {
    expect(run("CHK-02")).toEqual({
      found: "134 found, 109 unique, 9 read in full, 8 included",
    })
  })

  const unfinished = cell("sources", "LIT-04", { author: "" })

  it.each([
    [
      [dropped(null), unfinished],
      "Fill in how many records were dropped by title or abstract.",
    ],
    [
      [dropped(2.5)],
      "Fill in how many records were dropped by title or abstract.",
    ],
    [[unfinished, dropped(96)], "Not complete yet: LIT-04."],
    [
      [dropped(96)],
      "The counts do not add up: 3 records are neither dropped nor listed.",
    ],
    [
      [dropped(98)],
      "The counts do not add up: 1 record is neither dropped nor listed.",
    ],
    [
      [dropped(101)],
      "The counts do not add up: 2 more records are dropped or listed than were found.",
    ],
    [
      [dropped(100)],
      "The counts do not add up: 1 more record is dropped or listed than were found.",
    ],
  ])("fails (%#) with what to do", (changes, problem) => {
    expect(run("CHK-02", after(...changes)).problem).toBe(problem)
  })

  it("fails when a search is taken back", () => {
    expect(
      run("CHK-02", after(cell("searches", "QRY-05", { status: "Planned" })))
    ).toEqual({
      found: "120 found, 99 unique, 9 read in full, 8 included",
      problem:
        "The counts do not add up: 10 more records are dropped or listed than were found.",
    })
  })
})

describe("CHK-03", () => {
  it("passes with the sample", () => {
    expect(run("CHK-03")).toEqual({
      found: "8 included, 2 excluded, 0 pending",
    })
  })

  const pending = cell("sources", "LIT-05", { stage: "Pending" })

  it.each([
    [
      [cell("sources", "LIT-04", { questions: "" }), pending],
      "Not complete yet: LIT-04.",
    ],
    [[pending], "Still pending: LIT-05."],
    [[without("sources", "LIT-05")], "Only 7 of 8 sources are included."],
  ])("fails (%#) with what to do", (changes, problem) => {
    expect(run("CHK-03", after(...changes)).problem).toBe(problem)
  })

  it("follows its limit", () => {
    expect(
      run("CHK-03", SAMPLE, { ...startingLimits, min_included_sources: 9 })
        .problem
    ).toBe("Only 8 of 9 sources are included.")
  })

  it("counts the sources it finds pending", () => {
    expect(run("CHK-03", after(pending)).found).toBe(
      "7 included, 2 excluded, 1 pending"
    )
  })
})

describe("the limits", () => {
  it("belong to research, with their range", () => {
    for (const [key, name, startsOn, to, says] of [
      [
        "min_searches",
        "Minimum searches",
        4,
        50,
        "Enter a whole number from 1 to 50.",
      ],
      [
        "min_unique_records",
        "Minimum unique records",
        50,
        10_000,
        "Enter a whole number from 1 to",
      ],
      [
        "min_included_sources",
        "Minimum included sources",
        8,
        200,
        "Enter a whole number from 1 to 200.",
      ],
    ] as const) {
      const limit = limitsOfRoute("AC-RD").find((each) => each.key === key)!

      expect(limit).toMatchObject({ name, startsOn, rule: "at_least" })
      expect(limitsOfRoute("AC-PD").some((each) => each.key === key)).toBe(
        false
      )

      const typed = (value: string) =>
        limitFieldsOf(key).safeParse({ value, reason: "Agreed in class." })

      expect(typed("1").success).toBe(true)
      expect(typed(String(to)).success).toBe(true)

      for (const wrong of ["0", "1.5", String(to + 1)]) {
        expect(typed(wrong).error?.issues[0]?.message).toContain(says)
      }
    }
  })

  it("set the least number of searches and sources", () => {
    const limits = {
      ...startingLimits,
      min_searches: 6,
      min_included_sources: 11,
    }

    for (const [toolId, field, least] of [
      [SEARCH_STRATEGY, "searches", 6],
      [SOURCE_SCREENING, "sources", 11],
    ] as const) {
      expect(limitedRowProblems(toolId, SAMPLE[toolId]!, limits)).toEqual([
        { field, message: `Add at least ${least} rows.` },
      ])
      expect(
        limitedRowProblems(toolId, SAMPLE[toolId]!, startingLimits)
      ).toEqual([])
      expect(
        withLimitedRows(getTool(toolId)!, limits).fields.find(
          ({ key }) => key === field
        )
      ).toMatchObject({ leastRows: least })
    }
  })
})

describe("the gate RG-3", () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.resetModules()
  })

  it("has its four release rows and what each role signs for", () => {
    expect(gateOf("04C").releases).toEqual([
      {
        id: "REL-01",
        deliverable: "P3.1 PRISMA Search Strategy & Query Log",
        owner: "DE",
      },
      {
        id: "REL-02",
        deliverable: "P3.2 Traceable Source Register & PRISMA Funnel",
        owner: "DE",
      },
      {
        id: "REL-03",
        deliverable: "P3.3 Evidence Extraction & Tech Prior-Art Matrix",
        owner: "DE",
      },
      {
        id: "REL-04",
        deliverable: "P3.4 Thematic Synthesis & Gap Routing Dossier",
        owner: "AN",
      },
    ])
    expect(gateOf("04C").signsFor).toEqual({
      DE: "PRISMA search, screening and synthesis",
      AN: "Quantitative metrics and prior art",
      PL: "Report and gap routing",
    })
  })

  it.each(["production", "development"] as const)(
    "in %s has all four screens and six checks",
    async (environment) => {
      vi.resetModules()
      vi.stubEnv("NODE_ENV", environment)

      const { gateOf: gateIn } = await import("@/lib/gates")
      const { registeredTools } = await import("@/lib/tools")
      const { workbookTools } = await import("@/server/workbook-tools")

      const screens = ["04C-P3.1", "04C-P3.2", "04C-P3.3", "04C-P3.4"]

      const checks = [
        "CHK-01",
        "CHK-02",
        "CHK-03",
        "CHK-04",
        "CHK-05",
        "CHK-06",
      ]

      expect(
        registeredTools.flatMap(({ id, workbook }) =>
          workbook === "04C" ? [id] : []
        )
      ).toEqual(screens)
      expect(workbookTools["04C"] ?? []).toEqual(screens)
      expect(gateIn("04C").checks.map(({ id }) => id)).toEqual(checks)
      expect(gateIn("04C").releases).toHaveLength(screens.length)
    }
  )
})
