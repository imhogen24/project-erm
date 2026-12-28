import type { TableField } from "@imhogen/engine/tools/define-tool"
import { renderToStaticMarkup } from "react-dom/server"
import { expect, it } from "vitest"

import { TableEditor } from "@imhogen/ui/components/table-editor"

const drawn = (more: Partial<TableField> = {}) =>
  renderToStaticMarkup(
    <TableEditor
      field={{
        key: "machines",
        label: "Machines",
        type: "table",
        required: false,
        readOnly: true,
        systemFilled: true,
        columns: [{ key: "name", label: "Name", type: "text" }],
        ...more,
      }}
      rows={[]}
      computed={[]}
      onChange={() => undefined}
      errors={[]}
    />
  )

it("a table nobody types in says what its definition says while it has no rows", () => {
  expect(drawn()).toContain("None")

  const html = drawn({ emptySays: "No custom machines." })

  expect(html).toContain("No custom machines.")
  expect(html).not.toContain("None")
})
