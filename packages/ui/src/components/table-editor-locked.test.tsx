import type { TableField } from "@imhogen/engine/tools/define-tool"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import type { RawRow } from "@imhogen/ui/components/field-control"
import { TableEditor } from "@imhogen/ui/components/table-editor"

const field: TableField = {
  key: "tests",
  label: "Tests",
  type: "table",
  required: false,
  columns: [
    { key: "name", label: "Name", type: "text" },
    { key: "measured", label: "Measured", type: "number", lockedWhile: "lock" },
  ],
}

const rows: RawRow[] = [{ name: "One", measured: "168" }, { name: "Two" }]

const drawn = (isLocked: boolean, message?: string) =>
  renderToStaticMarkup(
    <TableEditor
      field={field}
      rows={rows}
      onChange={() => undefined}
      errors={
        message ? [{ field: "tests", row: 1, column: "measured", message }] : []
      }
      locked={isLocked ? field.columns.slice(1) : []}
    />
  )

const inputs = (html: string) => html.match(/<input[^>]*type="number"/g) ?? []

describe("a locked column", () => {
  it("reads as what it holds, and is typed in again once it is open", () => {
    expect(inputs(drawn(false))).toHaveLength(2)
    expect(inputs(drawn(true))).toHaveLength(0)
    expect(drawn(true)).toMatch(/fixed-cell[^>]*>168</)
    expect(drawn(true)).toMatch(/fixed-cell[^>]*>-</)
  })

  it("keeps a row with an answer in it, and says what is wrong in a cell", () => {
    expect(drawn(false)).toContain('aria-label="Remove row 1"')
    expect(drawn(true)).not.toContain('aria-label="Remove row 1"')
    expect(drawn(true)).toContain('aria-label="Remove row 2"')
    expect(drawn(true, "Leave this empty.")).toContain("Leave this empty.")
  })
})

describe("a locked day and time", () => {
  it("read as they did before the lock, never as they are stored", () => {
    const columns: TableField["columns"] = [
      { key: "name", label: "Name", type: "text" },
      { key: "day", label: "Day", type: "date", lockedWhile: "lock" },
      { key: "start", label: "Start", type: "time", lockedWhile: "lock" },
    ]

    const html = renderToStaticMarkup(
      <TableEditor
        field={{ ...field, columns }}
        rows={[{ name: "One", day: "2026-12-16", start: "13:30" }]}
        onChange={() => undefined}
        errors={[]}
        locked={columns.slice(1)}
      />
    )

    expect(html).toMatch(/fixed-cell[^>]*>16 Dec 2026</)
    expect(html).toMatch(/fixed-cell[^>]*>01:30 PM</)
    expect(html).not.toContain("2026-12-16")
  })
})

const summary: TableField = {
  key: "summary",
  label: "Summary",
  type: "table",
  required: false,
  readOnly: true,
  fixedRows: [{ section: "Risks" }],
  columns: [
    { key: "section", label: "Section", type: "text" },
    {
      key: "status",
      label: "Status",
      type: "select",
      options: ["Passed", "Failed"],
      systemFilled: true,
      warnsOn: ["Failed"],
    },
  ],
}

describe("a summary the app works out", () => {
  it("says Failed without a red row until somebody typed something", () => {
    const shown = (quiet: boolean) =>
      renderToStaticMarkup(
        <TableEditor
          field={summary}
          rows={[{ section: "Risks" }]}
          computed={[{ status: "Failed" }]}
          onChange={() => undefined}
          errors={[]}
          quiet={quiet}
        />
      )

    expect(shown(true)).toContain("Failed")
    expect(shown(true)).not.toContain("warn-row")
    expect(shown(false)).toContain("warn-row")
  })
})
