// eslint-disable-next-line no-restricted-imports -- React's own, not the app's server/
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import { computedCells } from "@imhogen/engine/fields/computed-columns"
import { drawingOf } from "@imhogen/engine/fields/diagrams"
import type { FormValues } from "@imhogen/engine/fields/values"
import {
  defineTool,
  type DiagramField as Diagram,
  type ToolInput,
} from "@imhogen/engine/tools/define-tool"
import { chartValues } from "@imhogen/ui/lib/chart-values"
import { DiagramField } from "@imhogen/ui/components/diagram-field"

type JsonObject = ReturnType<typeof computedCells>

const tool = (own: JsonObject) =>
  defineTool({
    id: "F1",
    name: "Test",
    workbook: "03B",
    fields: [
      {
        key: "rows",
        label: "Rows",
        type: "table",
        columns: [
          {
            key: "id",
            label: "ID",
            type: "text",
            numbered: { prefix: "R-", digits: 2, keptIn: "last" },
          },
          { key: "count", label: "Count", type: "number" },
          { key: "price", label: "Price", type: "currency" },
          {
            key: "copied",
            label: "Copied",
            type: "number",
            systemFilled: true,
          },
          {
            key: "total",
            label: "Total",
            type: "currency",
            systemFilled: true,
            computed: { times: "count", by: "price", currency: "GHS" },
          },
        ],
      },
      { key: "cap", label: "Cap", type: "number", systemFilled: true },
      {
        key: "last",
        label: "Last",
        type: "number",
        systemFilled: true,
        hidden: true,
      },
      // SAFETY: defineTool checks it, and refuses a wrong one.
      {
        key: "chart",
        label: "The chart",
        type: "diagram",
        kind: "chart",
        from: { rows: "rows" },
        name: { column: "id" },
        series: [{ column: "total", as: "bars" }],
        ...own,
      } as ToolInput["fields"][number],
    ],
  })

// The chart as the form draws it from what is typed and what the app works out.
function shown(
  own: JsonObject,
  {
    typed = {},
    held = typed,
    saved = {},
    ofApp = {},
  }: {
    typed?: FormValues
    held?: Parameters<typeof chartValues>[1]["held"]
    saved?: FormValues
    ofApp?: JsonObject
  }
) {
  const { fields } = tool(own)

  const values = chartValues(fields, {
    saved,
    typed,
    held,
    // SAFETY: the rows typed here are JSON.
    live: { ...ofApp, ...computedCells(fields, typed as JsonObject) },
    lastNumber: () => 7,
  })

  return renderToStaticMarkup(
    <DiagramField
      label="The chart"
      // SAFETY: the last field is the chart.
      drawing={drawingOf(fields, fields.at(-1) as Diagram, values)}
    />
  )
}

const cells = (markup: string) =>
  [...markup.matchAll(/<t[hd][^>]*>([^<]*)<\/t[hd]>/g)].map(([, text]) => text)

const rows = [
  { id: "R-02", count: 13, price: 120 },
  { id: "new:1", count: 2, price: 100 },
]

describe("a chart on the screen", () => {
  it("draws a worked-out amount, and a new row by the ID its save will give it", () => {
    expect(cells(shown({}, { typed: { rows } }))).toEqual([
      "ID",
      "Total",
      "R-02",
      "1,560",
      "R-08",
      "200",
    ])
  })

  it("draws a cell the app copied in, which what is typed leaves out", () => {
    expect(
      cells(
        shown(
          { series: [{ column: "copied", as: "bars" }] },
          {
            typed: { rows },
            held: { rows: rows.map((row) => ({ ...row, copied: "12" })) },
          }
        )
      ).filter((text) => text === "12")
    ).toHaveLength(2)
  })

  it("draws a list the app works out, over none that was saved", () => {
    const markup = shown(
      {
        from: {},
        worksFrom: ["rows"],
        name: { column: "option", label: "Option" },
        series: [{ column: "score", as: "bars", label: "Total score" }],
      },
      {
        ofApp: {
          chart: [
            { option: "ALT-01 (Diesel)", score: 2.850267 },
            { option: "ALT-05 (Electric)", score: 2.98798 },
          ],
        },
      }
    )

    expect(cells(markup)).toEqual([
      "Option",
      "Total score",
      "ALT-01 (Diesel)",
      "2.850267",
      "ALT-05 (Electric)",
      "2.98798",
    ])
    expect(markup).toContain(">2.85</text>")
  })

  it("forgets a limit the app no longer works out, though it was saved", () => {
    const own = {
      from: { rows: "rows", limit: "cap" },
      limit: { name: "Cap", side: "atMost" },
    }

    const values = { typed: { rows }, saved: { cap: 1000 } }

    expect(shown(own, values)).toContain("Over Cap")
    expect(shown(own, { ...values, ofApp: { cap: "" } })).not.toContain("Cap")
  })

  it("is one figure with its label, whose picture a screen reader passes by", () => {
    const markup = shown({}, { typed: { rows } })

    expect(markup).toMatch(/^<figure aria-label="The chart"/)
    expect(markup).toContain('<svg aria-hidden="true"')
    expect(markup).not.toContain("tabindex")
  })

  it("says so when there is no number to draw", () => {
    expect(shown({}, { typed: { rows: [{ count: 4 }] } })).toContain(
      "No numbers to draw yet"
    )
  })
})
