import type { TableField } from "@imhogen/engine/tools/define-tool"
import { renderToStaticMarkup } from "react-dom/server"
import { expect, it } from "vitest"

import { TableEditor } from "@imhogen/ui/components/table-editor"

const field: TableField = {
  key: "audits",
  label: "Audits",
  type: "table",
  required: false,
  onlyFixedRows: true,
  fixedRows: [{ id: "QA-01" }, { id: "QA-02" }],
  columns: [
    { key: "id", label: "ID", type: "text" },
    { key: "note", label: "Note", type: "text" },
    { key: "result", label: "Result", type: "text", systemFilled: true },
  ],
}

const drawn = (unneededRows?: number[]) =>
  renderToStaticMarkup(
    <TableEditor
      field={{ ...field, unneededRows }}
      rows={[{ id: "QA-01", note: "Left over" }, { id: "QA-02" }]}
      computed={[{ result: "Not needed" }, { result: "Pending" }]}
      onChange={() => undefined}
      errors={[]}
    />
  )

it("a row the project does not need has - in place of what is typed, and keeps its result", () => {
  expect(drawn()).toContain('id="audits-0-note"')
  expect(drawn()).toContain("Left over")

  const html = drawn([0])

  expect(html).not.toContain('id="audits-0-note"')
  expect(html).not.toContain("Left over")
  expect(html).toMatch(/fixed-cell[^>]*>-</)
  expect(html).toContain("Not needed")
  expect(html).toContain('id="audits-1-note"')
})
