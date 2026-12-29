import type { ToolDefinition } from "@imhogen/engine/tools/define-tool"
import { renderToStaticMarkup } from "react-dom/server"
import { expect, it } from "vitest"

import { RecordAppProvider } from "@imhogen/ui/components/record-app"
import { ToolForm } from "@imhogen/ui/components/tool-form"

const nothing = () => undefined

// A grid of one factor and one run, whose numbers start at `min`.
function gridFrom(min: number) {
  // SAFETY: every key left out may be left out of a definition.
  const tool = {
    id: "A grid",
    name: "A grid",
    workbook: "none",
    tier: "both",
    fields: [
      {
        key: "factors",
        label: "Factors",
        type: "table",
        columns: [
          { key: "id", label: "ID", type: "text" },
          { key: "name", label: "Name", type: "text" },
        ],
      },
      {
        key: "levels",
        label: "Levels",
        type: "itemGrid",
        required: true,
        itemsFrom: { field: "factors", column: "id", describedBy: "name" },
        itemName: "factor",
        rowName: { one: "run", many: "runs" },
        rows: { fixed: ["First"] },
        before: [],
        after: [],
        cells: [
          {
            key: "s",
            label: "Level",
            type: "number",
            min,
            max: 9,
            decimals: 1,
          },
        ],
        foot: [],
      },
    ],
  } as ToolDefinition

  return renderToStaticMarkup(
    <RecordAppProvider
      app={{
        hasLiveValues: () => false,
        liveValues: nothing,
        upload: () => Promise.reject(new Error("No uploads here")),
      }}
    >
      <ToolForm
        tool={tool}
        values={{ factors: [{ id: "F-1", name: "Heat" }] }}
        onSave={nothing}
        onSubmit={nothing}
      />
    </RecordAppProvider>
  )
}

// The keys a phone shows for the numbers of a grid that start at `min`.
const keysFrom = (min: number) =>
  new Set(
    [...gridFrom(min).matchAll(/inputmode="([^"]*)"/gi)].map(([, keys]) => keys)
  )

it("has number keys on a phone, and all keys where a minus may be typed", () => {
  expect(keysFrom(0)).toEqual(new Set(["decimal"]))
  expect(keysFrom(-1)).toEqual(new Set(["text"]))
})

// Academy leads the keyboard to a cell by these (components/tools/focus-place.ts).
it("says which item, row and column a cell is, for a phone and a wide screen", () => {
  const html = gridFrom(0)

  expect(html.match(/data-grid-cell="F-1\/1\/s"/g)).toHaveLength(2)
  expect(html.match(/data-grid-item="F-1"/g)).toHaveLength(1)
})
