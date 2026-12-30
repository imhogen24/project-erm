import { describe, expect, it } from "vitest"

import type { ApprovedRow } from "@/server/ai/approved-work/rows"

import { checkedSlides } from "./slides-checks"
import type { AiSlides } from "./slides-schema"

const row = (
  screen: string,
  label: string,
  at: ApprovedRow["at"],
  values: string[]
): ApprovedRow => ({
  screen,
  label,
  at,
  part: `${screen}:part`,
  toolId: `02X-${screen}`,
  cells: values.map((value) => ({ label: "Says", value })),
})

const rowByKey = new Map([
  ["T1", row("P6.3", "TST-01", [6, 2, 0], ["Peeling efficiency", "94.2%"])],
  ["T2", row("P6.3", "TST-02", [6, 2, 1], ["Throughput", "168 kg/hr"])],
  ["D22", row("P1.6", "DS-022", [1, 5, 21], ["At least", "92", "%"])],
  ["D1", row("P1.6", "DS-001", [1, 5, 0], ["At least", "150", "kg/hr"])],
])

const EFFICIENCY = "Peeling efficiency 94.2%, target at least 92%"

const THROUGHPUT = "Throughput 168 kg/hr, target at least 150 kg/hr"

type Drafted = AiSlides["slides"][number]

const point = (text = EFFICIENCY, sources = ["T1", "D22"]) => ({
  text,
  sources,
})

const slide = (change: Partial<Drafted> = {}): Drafted => ({
  heading: "The prototype met its targets",
  points: [point()],
  part: "",
  say: { text: "", sources: [] },
  ...change,
})

const check = (
  slides: Drafted[],
  against: Partial<Parameters<typeof checkedSlides>[1]> = {}
) =>
  checkedSlides(
    { slides },
    {
      rowByKey,
      offered: new Set(["02F-P6.3:tests"]),
      payload: undefined,
      earlier: [],
      ...against,
    }
  )

const cellsOf = (...asked: Parameters<typeof check>) =>
  check(...asked).map(({ cells }) => cells)

describe("a point the AI drafted", () => {
  it("is kept with its sources, grouped by screen, the latest first", () => {
    expect(
      check([slide({ points: [point(), point(THROUGHPUT, ["D1", "T2"])] })])
    ).toMatchObject([
      {
        tableKey: "slides",
        rowId: null,
        cells: {
          heading: "The prototype met its targets",
          points: `${EFFICIENCY}\n${THROUGHPUT}`,
          approved: "",
          sources: "P6.3 TST-01, TST-02; P1.6 DS-001, DS-022",
          say: "",
        },
      },
    ])
  })

  it.each([
    ["a number in neither source", "Throughput 12% above target", ["T2", "D1"]],
    ["an ID in no source", "Passed TST-02", ["T1"]],
    ["no source", "Next we improve the drum", []],
    ["a source that was not sent", "Next we improve the drum", ["X9"]],
    ["over 140 characters", "word ".repeat(29), ["T1"]],
  ])(
    "is dropped with %s, and the slide with its last one",
    (_n, text, sources) => {
      const bad = { text, sources }

      expect(cellsOf([slide({ points: [bad, point()] })])).toMatchObject([
        { points: EFFICIENCY },
      ])
      expect(check([slide({ points: [bad] })])).toEqual([])
    }
  )

  it("is one of the first six that are left", () => {
    const points = Array.from({ length: 8 }, (_, at) =>
      point(`Point ${"abcdefgh"[at]}`)
    )

    points[0] = point("Dropped 77")

    expect(cellsOf([slide({ points })])[0]!.points!.split("\n")).toEqual(
      ["b", "c", "d", "e", "f", "g"].map((each) => `Point ${each}`)
    )
  })
})

describe("what to say", () => {
  it("is kept with a source of its own, which Sources does not name", () => {
    const [kept] = check([
      slide({ say: { text: "It reached 168 kg/hr.", sources: ["T2"] } }),
    ])

    expect(kept!.cells.say).toBe("It reached 168 kg/hr.")
    expect(kept!.cells.sources).toBe("P6.3 TST-01; P1.6 DS-022")
    expect(kept!.sources.map(({ name }) => name)).toContain("P6.3 TST-02")
  })

  it.each([
    [
      "a number it has no source for",
      { text: "It cost 900.", sources: ["T1"] },
    ],
    ["no source", { text: "It went well.", sources: [] }],
    ["over 1,500 characters", { text: "word ".repeat(301), sources: ["T1"] }],
  ])("is left empty with %s", (_name, say) => {
    expect(cellsOf([slide({ say })])).toMatchObject([
      { say: "", points: EFFICIENCY },
    ])
  })
})

describe("a slide", () => {
  it.each([
    ["without a heading", ""],
    ["with a heading over 80 characters", "h".repeat(81)],
    ["with a number in its heading that no point has", "All 7 targets met"],
    ["with an ID in its heading that no point has", "TST-02 passed"],
  ])("is dropped %s", (_name, heading) => {
    expect(check([slide({ heading })])).toEqual([])
  })

  it("may have a number of its points in its heading", () => {
    expect(check([slide({ heading: "94.2% peeled" })])).toHaveLength(1)
  })

  it("has only a part that approved work offers", () => {
    expect(
      cellsOf([
        slide({ part: "02F-P6.3:tests" }),
        slide({ heading: "Photos", part: "02F-P6.3:photos" }),
      ]).map(({ approved }) => approved)
    ).toEqual(["02F-P6.3:tests", ""])
  })

  it("is dropped when its heading exists, waits or came before", () => {
    const heading = "the  PROTOTYPE met its targets"

    expect(
      check([slide({ heading })], {
        payload: { slides: [{ heading: "The prototype met its targets" }] },
      })
    ).toEqual([])
    expect(
      check([slide({ heading })], {
        earlier: [
          {
            state: "pending",
            cells: { heading: "The prototype met its targets" },
          },
        ],
      })
    ).toEqual([])
    expect(check([slide(), slide({ heading })])).toHaveLength(1)
  })

  it("is dropped when the same was rejected, and not with another point", () => {
    const earlier = [
      {
        state: "rejected" as const,
        cells: { heading: "The prototype met its targets", points: EFFICIENCY },
      },
    ]

    expect(check([slide()], { earlier })).toEqual([])
    expect(
      check([slide({ points: [point(THROUGHPUT, ["T2", "D1"])] })], { earlier })
    ).toHaveLength(1)
  })
})

describe("how many slides are kept", () => {
  const many = Array.from({ length: 14 }, (_, at) =>
    slide({ heading: `Slide ${"abcdefghijklmn"[at]}` })
  )

  const held = (count: number) => ({
    slides: Array.from({ length: count }, (_, at) => ({ heading: `H${at}` })),
  })

  it("is the first twelve", () => {
    const kept = cellsOf(many)

    expect(kept).toHaveLength(12)
    expect(kept[0]!.heading).toBe("Slide a")
  })

  it("is as many as bring the sheet to forty, with those that wait", () => {
    expect(check(many, { payload: held(37) })).toHaveLength(3)
    expect(
      check(many, {
        payload: held(37),
        earlier: [{ state: "pending", cells: { heading: "Other" } }],
      })
    ).toHaveLength(2)
    expect(check(many, { payload: held(40) })).toEqual([])
    // An empty first row gives way.
    expect(
      check(many, { payload: { slides: [{}, ...held(38).slides] } })
    ).toHaveLength(2)
  })
})

describe("sources that are too long", () => {
  it("end after the last that fits, with how many more", () => {
    const rows = new Map(
      Array.from({ length: 40 }, (_, at) => {
        const label = `DS-${String(at + 1).padStart(3, "0")}`

        return [label, row("P1.6", label, [1, 5, at], ["Kept"])] as const
      })
    )

    const [cells] = cellsOf(
      [slide({ points: [point("All kept", [...rows.keys()])] })],
      { rowByKey: rows }
    )

    const shown = cells!.sources!.match(/DS-/g)!.length

    expect(cells!.sources!.length).toBeLessThanOrEqual(200)
    expect(cells!.sources).toMatch(new RegExp(` and ${40 - shown} more$`))
    // Another one would not have fitted.
    expect(cells!.sources!.length).toBeGreaterThan(200 - 10)
  })
})
