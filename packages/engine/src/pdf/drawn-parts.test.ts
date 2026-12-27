import { describe, expect, it } from "vitest"

import { defineApp } from "../app/app-definition"
import type { JsonObject } from "../db/schema"
import { testApp } from "../testing/test-app"
import { defineTool } from "../tools/define-tool"

import { drawnPartsOf } from "./drawn-parts"

defineApp({ ...testApp, roles: ["PM"], workbooks: ["wb02"] })

const scene = "file:00000000-0000-4000-8000-000000000001"

const tool = defineTool({
  id: "D9.8",
  name: "Test Tool",
  workbook: "wb02",
  fields: [
    { key: "client", label: "Client", type: "text", section: "Brief" },
    { key: "due", label: "Due", type: "date", section: "Brief" },
    {
      key: "costs",
      label: "Costs",
      type: "table",
      section: "Brief",
      columns: [
        { key: "item", label: "Item", type: "text" },
        { key: "amount", label: "Amount", type: "number" },
        {
          key: "status",
          label: "Status",
          type: "select",
          options: ["Pending", "Done"],
          startsAs: "Pending",
        },
      ],
    },
    { key: "remark", label: "Remark", type: "longText", section: "Brief" },
    { key: "sketch", label: "Sketch", type: "drawing" },
    {
      key: "chart",
      label: "Costs by item",
      type: "diagram",
      kind: "chart",
      from: { rows: "costs" },
      name: { column: "item" },
      series: [{ column: "amount", as: "bars" }],
    },
    {
      key: "guide",
      label: "Guide",
      type: "table",
      readOnly: true,
      columns: [{ key: "text", label: "Text", type: "text" }],
      fixedRows: [{ text: "Read this first" }],
    },
    { key: "terms", label: "Terms", type: "instruction", content: "Sign it." },
    { key: "signOff", label: "Sign-off", type: "signature", signedBy: ["PM"] },
    { key: "note", label: "Note", type: "longText" },
    { key: "agreed", label: "Agreed", type: "boolean" },
  ],
})

const full: JsonObject = {
  client: "Ama",
  costs: [{ item: "Motor", amount: 900, status: "Pending" }],
  remark: "Paid in two parts",
  sketch: { scene, image: scene },
  signOff: { signedBy: "Ama", signedAt: "2026-12-01T09:00:00.000Z" },
  note: "Send it",
}

const keysOf = (values: JsonObject) =>
  drawnPartsOf(tool, values).map(({ key }) => key)

describe("the parts of a screen", () => {
  it("are each table, drawing and diagram, and one for each box of plain fields", () => {
    expect(
      drawnPartsOf(tool, full).map(({ key, title, fields }) => [
        key,
        title,
        fields,
      ])
    ).toEqual([
      // The remark goes on in the box of the brief, after the table.
      ["client", "Brief", ["client", "due", "remark"]],
      ["costs", "Costs", ["costs"]],
      ["sketch", "Sketch", ["sketch"]],
      // A change to what a chart is drawn from is a change of the chart.
      ["chart", "Costs by item", ["chart", "costs"]],
      ["note", "More details", ["note", "agreed"]],
    ])
  })

  it("hold what the PDF draws of them", () => {
    expect(
      drawnPartsOf(tool, full).find(({ key }) => key === "costs")!.sections
    ).toEqual([
      expect.objectContaining({
        kind: "table",
        rows: [["Motor", "900", "Pending"]],
      }),
    ])
  })

  it.each<[string, JsonObject, string]>([
    ["a box with no answer", { client: "", due: null, remark: " " }, "client"],
    ["a table with no row", { costs: [] }, "costs"],
    [
      "a table with only what a row starts on",
      { costs: [{ item: "", status: "Pending" }] },
      "costs",
    ],
    ["a canvas with nothing on it", { sketch: null }, "sketch"],
    ["a chart with no numbers", { costs: [{ item: "Motor" }] }, "chart"],
    ["a box with only an unticked box", { note: "", agreed: false }, "note"],
  ])("leave out %s", (_, empty, key) => {
    expect(keysOf(full)).toContain(key)
    expect(keysOf({ ...full, ...empty })).not.toContain(key)
  })

  it("are never a signature, a fixed text or a table of the sheet's own texts", () => {
    expect(keysOf(full)).not.toEqual(
      expect.arrayContaining([expect.stringMatching(/signOff|terms|guide/)])
    )
  })
})
