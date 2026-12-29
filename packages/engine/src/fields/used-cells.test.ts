import { describe, expect, it } from "vitest"

import { defineApp } from "../app/app-definition"
import { testApp } from "../testing/test-app"
import { defineTool, type Column } from "../tools/define-tool"
import { cellLabel, isUsed, toneOf } from "./used-cells"

defineApp({ ...testApp, workbooks: ["wb01"] })

const limit: Pick<Column, "label" | "usedWhen" | "labelWhen"> = {
  label: "Limit",
  usedWhen: { column: "kind", is: ["Stress", "Own"] },
  labelWhen: [
    { column: "check", is: { "At most": "At most" } },
    { column: "kind", is: { Stress: "Allowable (MPa)" } },
  ],
}

describe("a cell of a card", () => {
  it("is used only for the options that need it", () => {
    expect(isUsed(limit, { kind: "Stress" })).toBe(true)
    expect(isUsed(limit, { kind: "Speed" })).toBe(false)
    expect(isUsed(limit, {})).toBe(false)
  })

  it("is called after the first choice that names it, or as its column", () => {
    expect(cellLabel(limit, { kind: "Stress" })).toBe("Allowable (MPa)")
    expect(cellLabel(limit, { kind: "Own", check: "At most" })).toBe("At most")
    expect(cellLabel(limit, { kind: "Own" })).toBe("Limit")
    expect(cellLabel({ label: "Name" }, { kind: "Stress" })).toBe("Name")
  })
})

describe("a definition with cards", () => {
  const define = (layout: "table" | "cards", option: string) => () =>
    defineTool({
      id: "cards",
      name: "Cards",
      workbook: "wb01",
      tier: "both",
      fields: [
        {
          key: "rows",
          label: "Rows",
          type: "table",
          layout,
          columns: [
            {
              key: "kind",
              label: "Kind",
              type: "select",
              options: ["Stress", "Speed"],
            },
            {
              key: "limit",
              label: "Limit",
              type: "number",
              labelWhen: [{ column: "kind", is: { [option]: "Allowable" } }],
            },
          ],
        },
      ],
    })

  it("may name a cell after an option of its row, and only there", () => {
    const refused = /called after a choice only in a table of cards/

    expect(define("cards", "Stress")).not.toThrow()
    expect(define("cards", "Weight")).toThrow(refused)
    // A table has a header, which has one name for every row.
    expect(define("table", "Stress")).toThrow(refused)
  })
})

describe("the tone of a cell", () => {
  const define = (isWorkedOut: boolean) =>
    defineTool({
      id: "toned",
      name: "Toned",
      workbook: "wb01",
      tier: "both",
      fields: [
        {
          key: "rows",
          label: "Rows",
          type: "table",
          columns: [
            {
              key: "status",
              label: "Status",
              type: "text",
              tones: { Started: "done", Blocked: "bad" },
              ...(isWorkedOut && { systemFilled: true, wraps: true as const }),
            },
          ],
        },
      ],
    })

  it("is that of the start of a text the app works out", () => {
    const [table] = define(true).fields
    const column = table?.type === "table" ? table.columns[0]! : undefined

    expect(toneOf(column!, "Started, IGA-2026-460")).toBe("done")
    expect(toneOf(column!, "Blocked")).toBe("bad")
    expect(toneOf(column!, "Ready to start")).toBeUndefined()
  })

  it("is not for a text somebody types", () => {
    expect(() => define(false)).toThrow(/take a tone/)
  })

  it("is that of the whole option of a list", () => {
    const list = { tones: { No: "bad" }, type: "select" } as const

    expect(toneOf({ key: "a", label: "A", options: [], ...list }, "No")).toBe(
      "bad"
    )
    expect(
      toneOf({ key: "a", label: "A", options: [], ...list }, "No, later")
    ).toBeUndefined()
  })
})
