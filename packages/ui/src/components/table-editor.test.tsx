import type { TableField } from "@imhogen/engine/tools/define-tool"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import { TableEditor } from "@imhogen/ui/components/table-editor"

const nothing = () => undefined

const field: TableField = {
  key: "decisions",
  label: "Decisions",
  type: "table",
  required: false,
  columns: [{ key: "text", label: "Decision", type: "text" }],
}

const drawn = (disabled: boolean) =>
  renderToStaticMarkup(
    <TableEditor
      field={field}
      rows={[]}
      onChange={nothing}
      errors={[]}
      disabled={disabled}
    />
  )

describe("a table with no rows", () => {
  it("says how to start only where rows can be added", () => {
    expect(drawn(false)).toContain("Press Add row to start the list.")
    expect(drawn(false)).toContain("Add row</button>")

    expect(drawn(true)).toContain("Nothing here yet")
    expect(drawn(true)).not.toContain("Press Add row")
  })
})
