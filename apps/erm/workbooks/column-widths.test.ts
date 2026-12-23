import { describe, expect, test } from "vitest"

import { allTools } from "@/workbooks"
import { kindOf, tableLayout, widthsOf } from "@imhogen/ui/lib/column-widths"

function tableOf(toolId: string, key: string) {
  const field = allTools
    .find((tool) => tool.id === toolId)
    ?.fields.find((each) => each.key === key)

  if (field?.type !== "table") {
    throw new Error(`${toolId} has no table ${key}`)
  }

  return field
}

describe("column widths", () => {
  test("D2.1's clauses: SN narrow, the clause text widest", () => {
    const clauses = tableOf("D2.1", "clauses")

    expect(clauses.columns.map(kindOf)).toEqual([
      "serial",
      "text",
      "long",
      "standard",
    ])
    expect(tableLayout(clauses.columns).columns.split(" ")).toEqual([
      "6rem",
      "minmax(12rem,1.5fr)",
      "minmax(16rem,2.5fr)",
      "minmax(11rem,1fr)",
    ])
  })

  test("a column named SN is a serial number even when the app does not number it", () => {
    const category = tableOf("D2.1", "clauses").columns[1]!

    expect(kindOf({ ...category, key: "sn", label: "SN" })).toBe("serial")
  })

  test("short answers take less room than a choice", () => {
    const percentage = allTools
      .flatMap((tool) => tool.fields)
      .flatMap((field) => (field.type === "table" ? field.columns : []))
      .find((column) => column.type === "percentage")

    expect(percentage && kindOf(percentage)).toBe("short")
    expect(widthsOf(["serial", "short", "action"])).toBe(
      "max-content minmax(max-content,0.75fr) 3.5rem"
    )
  })

  test("a text column the app fills with long values is as wide as long text", () => {
    const vault = tableOf("D2.13", "vault")

    const naming = vault.columns.findIndex(
      (column) => column.type === "text" && !column.numbered
    )

    expect(
      tableLayout(vault.columns, vault.fixedRows).columns.split(" ")[naming]
    ).toMatch(/,2\.5fr\)$/)
    expect(naming).toBeGreaterThan(0)
  })

  test("a column is never narrower than its header on one line", () => {
    const lifePhases = tableOf("P1.2", "lifePhaseAnalysis")

    const conditions = lifePhases.columns.findIndex(
      (column) => column.label === "Conditions (Operating/External)"
    )

    // 31 characters of header: wider than a text column's 12rem floor.
    expect(tableLayout(lifePhases.columns).columns.split(" ")[conditions]).toBe(
      "minmax(19.5rem,1.5fr)"
    )
  })

  test("a value the table opens with sets its column's least width", () => {
    const phase = tableOf("P1.2", "lifePhaseAnalysis").columns[0]!

    const opened = tableLayout([phase], [], false, {
      [phase.key]: ["Manufacturing/Fabrication"],
    })

    expect(opened.columns).toBe("minmax(17.5rem,1.5fr)")
  })

  test("the table's least width adds up its columns and a Remove column", () => {
    const layout = tableLayout(tableOf("D2.1", "clauses").columns, [], true)

    expect(layout.least).toBe("48.5rem")
  })
})
