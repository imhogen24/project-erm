import { describe, expect, it } from "vitest"

import { defineApp } from "../app/app-definition"
import type { JsonObject } from "../db/schema"
import { testApp } from "../testing/test-app"
import {
  defineTool,
  type DiagramField,
  type ToolInput,
} from "../tools/define-tool"

import {
  axisOf,
  isWrongSide,
  legendOf,
  valueText,
  type ChartDrawing,
} from "./chart"
import { chartPictures, chartTable, roughWidth, wrapped } from "./chart-layout"
import { computedCells } from "./computed-columns"
import { drawingOf, fieldsDrawnFrom, isEmptyDrawing } from "./diagrams"
import { withLive } from "./with-live"

defineApp(testApp)

type InputField = ToolInput["fields"][number]

const table = {
  key: "rows",
  label: "Rows",
  type: "table",
  columns: [
    {
      key: "id",
      label: "ID",
      type: "text",
      numbered: { prefix: "P-", digits: 2 },
    },
    { key: "name", label: "Name", type: "text" },
    { key: "a", label: "A", type: "number" },
    { key: "b", label: "B", type: "number" },
    { key: "price", label: "Price", type: "currency" },
    { key: "most", label: "Most", type: "number" },
    {
      key: "total",
      label: "Total",
      type: "currency",
      systemFilled: true,
      computed: { times: "a", by: "price", currency: "GHS" },
    },
  ],
} as const satisfies InputField

const chart = {
  key: "chart",
  label: "Chart",
  type: "diagram",
  kind: "chart",
  from: { rows: "rows" },
  name: { column: "name" },
  series: [{ column: "a", as: "bars" }],
} as const satisfies InputField

const define = (own: JsonObject, ...more: InputField[]) =>
  defineTool({
    id: "F1",
    name: "Test",
    workbook: "book1",
    fields: [
      table,
      ...more,
      // SAFETY: defineTool checks it, which is what some of these tests are about.
      { ...chart, ...own } as InputField,
    ],
  })

function draw(own: JsonObject, values: JsonObject, ...more: InputField[]) {
  const { fields } = define(own, ...more)

  const drawn = drawingOf(
    fields,
    // SAFETY: `define` adds this one, a diagram.
    fields.find(({ key }) => key === "chart") as DiagramField,
    withLive(values, computedCells(fields, values))
  )

  // SAFETY: the kind is the chart's.
  return drawn as ChartDrawing
}

const wrongOf = ({ points }: ChartDrawing) =>
  points
    .filter(({ values }) => values.some((value) => value?.isWrong))
    .map(({ name }) => name)

describe("the axis", () => {
  it.each([
    ["takt against cycle", [16, 21, 35, 14, 48, 25], true, 0, 50, 10],
    ["mass in and out", [2500, 1000, 850, 496], true, 0, 2500, 500],
    ["scenarios", [848, 1085, 1210, 1040, 1000], true, 0, 1500, 500],
    [
      "option scores",
      [2.850267, 3.470811, 4.506196, 2.8, 2.98798],
      true,
      0,
      5,
      1,
    ],
    ["annual cost", [139200, 220800, 468000], true, 0, 500000, 100000],
    ["below the ceiling", [-20000, -80000, -45000], true, -80000, 0, 20000],
    ["moisture", [11.8, 12.1, 11.5, 12.2, 12.5], false, 11.4, 12.6, 0.2],
    ["a flat line", [12, 12, 12], false, 0, 12, 2],
    ["bars of nothing", [0, 0], true, 0, 1, 1],
    ["a line of nothing", [0, 0], false, 0, 1, 1],
    ["both sides of zero", [-30, 45], true, -40, 60, 20],
    ["tiny", [0.0004, 0.0011], true, 0, 0.0012, 0.0002],
  ])("of %s", (_, numbers, hasBars, bottom, top, step) => {
    expect(axisOf(numbers, hasBars)).toMatchObject({ bottom, top, step })
  })

  it("has no rest of adding decimals, at its ends or between", () => {
    expect(axisOf([0.1 + 0.2, 0.6], true).ticks).toEqual([
      0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6,
    ])
    expect(axisOf([11.5, 12.5], false).ticks).toEqual([
      11.4, 11.6, 11.8, 12, 12.2, 12.4, 12.6,
    ])
  })

  it("has six steps at most and holds every number, whatever they are", () => {
    for (let index = 1; index < 400; index += 1) {
      const low = Math.sin(index) * 10 ** (index % 9)
      const high = low + Math.abs(Math.cos(index * 7)) * 10 ** (index % 7)
      const { ticks, bottom, top } = axisOf([low, high], index % 2 === 0)

      expect(ticks.length).toBeLessThanOrEqual(7)
      expect(bottom).toBeLessThanOrEqual(low + Math.abs(low) * 1e-9)
      expect(top).toBeGreaterThanOrEqual(high - Math.abs(high) * 1e-9)
    }
  })

  it("is found for numbers no screen would have", () => {
    const values = {
      rows: [
        { name: "x", a: 1e300 },
        { name: "y", a: 1e99 },
      ],
    }

    expect(draw({}, values).points[0]!.values).toEqual([undefined])
    expect(draw({}, values).axis.top).toBe(1e99)
  })
})

describe("the wrong side of the limit", () => {
  it.each([
    [35, 25, "atMost", true],
    [25, 25, "atMost", false],
    [16, 25, "atMost", false],
    [848, 1000, "atLeast", true],
    [1040, 1000, "atLeast", false],
    [1000, 1000, "atLeast", false],
    [35, undefined, "atMost", false],
    [0.1 + 0.2, 0.3, "atMost", false],
    [25.000001, 25, "atMost", true],
  ] as const)("%d against %s, %s: %s", (value, limit, side, wrong) => {
    expect(isWrongSide(value, limit, side)).toBe(wrong)
  })

  it("is judged in every series", () => {
    const drawn = draw(
      {
        series: [
          { column: "a", as: "bars" },
          { column: "b", as: "line" },
        ],
        limit: { name: "Most", number: 10, side: "atMost" },
      },
      { rows: [{ name: "x", a: 5, b: 11 }] }
    )

    expect(drawn.points[0]!.values).toEqual([
      { value: 5, isWrong: false },
      { value: 11, isWrong: true },
    ])
    expect(chartTable(drawn).rows).toEqual([["x", "5", "11", "10", "B"]])
  })
})

describe("the limit", () => {
  const byRow = { limit: { name: "Most", column: "most", side: "atMost" } }

  it("from a column is each row's own, and a row without one is not judged", () => {
    const drawn = draw(byRow, {
      rows: [
        { name: "x", a: 5, most: 4 },
        { name: "y", a: 5 },
        { name: "z", a: 5, most: 6 },
      ],
    })

    expect(drawn.points.map(({ limit }) => limit)).toEqual([4, undefined, 6])
    expect(wrongOf(drawn)).toEqual(["x"])
    expect(drawn.limit).toEqual({ name: "Most", wrong: "Over Most" })
    expect(chartTable(drawn).rows.map((row) => row.at(-1))).toEqual([
      "Yes",
      "-",
      "No",
    ])
  })

  it("of 0 is a limit", () => {
    expect(
      wrongOf(draw(byRow, { rows: [{ name: "x", a: 5, most: 0 }] }))
    ).toEqual(["x"])
  })

  it("joins neighbours with the same one into a line, with a gap where there is none", () => {
    const drawn = draw(byRow, {
      rows: [3, 3, undefined, 3, 4].map((most, index) => ({
        name: `r${index}`,
        a: 1,
        ...(most !== undefined && { most }),
      })),
    })

    const [picture] = chartPictures(
      drawn,
      { width: 600, height: 300, text: 12, textWidth: roughWidth },
      { scrolls: true }
    )

    const { limits } = picture!

    expect(limits).toHaveLength(3)
    expect(limits[0]!.x2 - limits[0]!.x1).toBeCloseTo(
      2 * (limits[1]!.x2 - limits[1]!.x1),
      1
    )
    expect(limits[1]!.x1).toBeGreaterThan(limits[0]!.x2)
    expect(limits[2]!.y).toBeLessThan(limits[1]!.y)
  })

  it("from a field follows it, and an empty one draws no line and needs no legend", () => {
    const field = { key: "top", label: "Top", type: "number" } as const

    const own = {
      from: { rows: "rows", limit: "top" },
      limit: { name: "Top", side: "atMost" },
    }

    const rows = [{ name: "x", a: 35 }]

    const drawn = draw(own, { rows, top: 25 }, field)

    expect(drawn.limit).toEqual({ name: "Top", number: 25, wrong: "Over Top" })
    expect(wrongOf(drawn)).toEqual(["x"])
    expect(legendOf(drawn).map(({ label }) => label)).toEqual([
      "A",
      "Top 25",
      "Over Top",
    ])

    const without = draw(own, { rows, top: null }, field)

    expect(without.limit).toBeUndefined()
    expect(wrongOf(without)).toEqual([])
    expect(legendOf(without)).toEqual([])
  })

  it("counts for the axis", () => {
    expect(
      draw(
        { limit: { name: "Most", number: 90, side: "atMost" } },
        { rows: [{ name: "x", a: 5 }] }
      ).axis.top
    ).toBe(100)
  })
})

describe("what becomes a point", () => {
  const named = (values: JsonObject, own: JsonObject = {}) =>
    draw(own, values).points.map(({ name, values: [value] }) => [
      name,
      value?.value,
    ])

  it("is every row with a name or a number, in the order of the rows", () => {
    expect(
      named({
        rows: [
          { name: "z", a: 3 },
          { name: "y" },
          { a: 2 },
          { name: "x", a: 0 },
          {},
          { name: "  ", a: null },
        ],
      })
    ).toEqual([
      ["z", 3],
      ["y", undefined],
      ["-", 2],
      ["x", 0],
    ])
  })

  it("is no row with only the ID the app gave it, which keeps its number", () => {
    expect(
      named(
        { rows: [{ a: 1 }, {}, { name: "Press" }, { a: 4 }] },
        { name: { column: "id" } }
      )
    ).toEqual([
      ["P-01", 1],
      ["P-03", undefined],
      ["P-04", 4],
    ])
  })

  it("is nothing when no row has a number", () => {
    const drawn = draw({}, { rows: [{ name: "x" }, { name: "y", b: 3 }] })

    expect(drawn.points).toEqual([])
    expect(isEmptyDrawing(drawn)).toBe(true)
    expect(isEmptyDrawing(draw({}, { rows: [{ a: 0 }] }))).toBe(false)
    expect(draw({}, {}).points).toEqual([])
  })

  it("breaks a line where a number is missing", () => {
    const [picture] = chartPictures(
      draw(
        { series: [{ column: "a", as: "line" }] },
        { rows: [{ a: 1 }, { a: 2 }, { name: "gap" }, { a: 3 }] }
      ),
      { width: 600, height: 300, text: 12, textWidth: roughWidth },
      { scrolls: true }
    )

    expect(picture!.lines[0]!.path.match(/[ML]/g)).toEqual(["M", "L", "M"])
    expect(picture!.dots).toHaveLength(3)
  })
})

describe("numbers the app worked out", () => {
  it("are drawn though they arrive as text", () => {
    const { points } = draw(
      { series: [{ column: "total", as: "bars" }] },
      { rows: [{ name: "x", a: 13, price: 120 }] }
    )

    expect(points[0]!.values[0]!.value).toBe(1560)
  })

  const options = {
    from: {},
    worksFrom: ["rows"],
    name: { column: "option", label: "Option" },
    series: [{ column: "score", as: "bars", label: "Total score" }],
  }

  it("are drawn from a list under the key of the chart", () => {
    const drawn = draw(options, {
      chart: [
        { option: "ALT-01 (Diesel)", score: 2.850267 },
        { option: "ALT-02 (Biomass)", score: 3.470811 },
        { option: "ALT-03 (Hybrid)", score: 4.506196 },
        { option: "ALT-04 (Solar)", score: 2.8 },
        { option: "ALT-05 (Electric)", score: "2.98798" },
        {},
      ],
    })

    expect(drawn.axis).toMatchObject({ bottom: 0, top: 5, step: 1 })
    expect(chartTable(drawn)).toEqual({
      head: ["Option", "Total score"],
      rows: [
        ["ALT-01 (Diesel)", "2.850267"],
        ["ALT-02 (Biomass)", "3.470811"],
        ["ALT-03 (Hybrid)", "4.506196"],
        ["ALT-04 (Solar)", "2.8"],
        ["ALT-05 (Electric)", "2.98798"],
      ],
    })
  })

  it("name the fields they come from, as any chart does", () => {
    const drawnFrom = (own: JsonObject, ...more: InputField[]) =>
      // SAFETY: the last field is the chart.
      fieldsDrawnFrom(define(own, ...more).fields.at(-1) as DiagramField)

    expect(drawnFrom(options)).toEqual(["rows"])
    expect(drawnFrom({})).toEqual(["rows"])
    expect(
      drawnFrom(
        {
          from: { rows: "rows", limit: "top" },
          limit: { name: "Top", side: "atMost" },
        },
        { key: "top", label: "Top", type: "number" }
      )
    ).toEqual(["rows", "top"])
  })
})

describe("the words", () => {
  it.each([
    [2500, "2,500"],
    [4.506196, "4.51"],
    [11.8, "11.8"],
    [-0.001, "0"],
  ])("%d reads %s", (value, said) => {
    expect(valueText(value)).toBe(said)
  })

  it("of a name take two lines and are then cut", () => {
    expect(
      wrapped("Hydraulic Press Dewatering Station", 8, 2, roughWidth)
    ).toEqual(["Hydraulic", expect.stringMatching(/^Press.*…$/)])
    expect(wrapped("WS-01", 8, 2, roughWidth)).toEqual(["WS-01"])
  })
})

describe("the picture", () => {
  const room = { width: 600, height: 300, text: 12, textWidth: roughWidth }

  const many = (count: number, a = 5) =>
    draw({}, { rows: Array.from({ length: count }, () => ({ name: "WS", a })) })

  it("on a screen is as wide as its room, or wider when the points need it", () => {
    const [few] = chartPictures(many(5), room, { scrolls: true })
    const [more] = chartPictures(many(30), room, { scrolls: true })

    expect(few!.width).toBeCloseTo(600, 1)
    expect(more!.width).toBeGreaterThan(30 * 40)
    expect(more!.height).toBe(300)
  })

  it("on paper goes on in a further one on the same axis, each as wide as the page at most", () => {
    const pictures = chartPictures(many(40), room, { scrolls: false })

    expect(pictures.length).toBeGreaterThan(1)
    expect(pictures.flatMap(({ bars }) => bars)).toHaveLength(40)
    expect(
      new Set(
        pictures.map(({ steps }) =>
          JSON.stringify(steps.map(({ text, y }) => [text, y]))
        )
      ).size
    ).toBe(1)

    for (const { steps, bars } of pictures) {
      expect(steps[0]!.x2).toBeLessThanOrEqual(600)
      expect(bars[0]!.width).toBeCloseTo(pictures[0]!.bars[0]!.width, 1)
    }
  })

  it("has all of its values or none", () => {
    const valuesIn = (drawn: ChartDrawing) =>
      chartPictures(drawn, room, { scrolls: true })[0]!.values

    expect(valuesIn(many(30))).toHaveLength(30)

    const long = draw(
      {},
      {
        rows: [
          ...Array.from({ length: 30 }, () => ({ name: "WS", a: 5 })),
          { name: "WS", a: 123456789.12 },
        ],
      }
    )

    expect(valuesIn(long)).toEqual([])
  })

  it("never lets two values of one point meet", () => {
    const lines = (a: number, b: number) =>
      chartPictures(
        draw(
          {
            series: [
              { column: "a", as: "line" },
              { column: "b", as: "line" },
            ],
          },
          {
            rows: [
              { name: "x", a, b },
              { name: "y", a: 1 },
            ],
          }
        ),
        room,
        { scrolls: true }
      )[0]!.values

    expect(lines(1, 100)).toHaveLength(3)
    expect(lines(99, 100)).toEqual([])
  })

  it("draws a bar below zero downwards, with its value under it", () => {
    const [picture] = chartPictures(
      draw(
        {},
        {
          rows: [
            { name: "x", a: -5 },
            { name: "y", a: 5 },
          ],
        }
      ),
      room,
      { scrolls: true }
    )

    const [under, over] = picture!.bars
    const zero = picture!.steps.find(({ isZero }) => isZero)!.y

    expect(under!.y).toBeCloseTo(zero, 1)
    expect(over!.y + over!.height).toBeCloseTo(zero, 1)
    expect(picture!.values[0]!.y).toBeGreaterThan(under!.y + under!.height)
  })
})

describe("legendOf", () => {
  it("leaves out a series with no number at any point while keeping the others' colours", () => {
    const drawn = draw(
      {
        series: [
          { column: "a", as: "bars", label: "Reading" },
          { column: "b", as: "line", label: "Lowest allowed" },
          { column: "most", as: "line", label: "Highest allowed" },
        ],
      },
      {
        rows: [
          { name: "TRL-01", a: 11.8, most: 12.5 },
          { name: "TRL-02", a: 12.1, most: 12.5 },
        ],
      }
    )

    expect(legendOf(drawn)).toEqual([
      { mark: "series", index: 0, as: "bars", label: "Reading" },
      { mark: "series", index: 2, as: "line", label: "Highest allowed" },
    ])
  })

  it("shows no legend when only one series has numbers and there is no limit", () => {
    const drawn = draw(
      {
        series: [
          { column: "a", as: "bars", label: "Reading" },
          { column: "b", as: "line", label: "Lowest allowed" },
        ],
      },
      { rows: [{ name: "TRL-01", a: 11.8 }] }
    )

    expect(legendOf(drawn)).toEqual([])
  })
})
