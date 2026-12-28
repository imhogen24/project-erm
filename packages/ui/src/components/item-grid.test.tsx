import type { ToolDefinition } from "@imhogen/engine/tools/define-tool"
import { renderToStaticMarkup } from "react-dom/server"
import { expect, it } from "vitest"

import { RecordAppProvider } from "@imhogen/ui/components/record-app"
import { ToolForm } from "@imhogen/ui/components/tool-form"

const nothing = () => undefined

// The keys a phone shows for the numbers of a grid that start at `min`.
function keysFrom(min: number) {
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

  const html = renderToStaticMarkup(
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

  return new Set(
    [...html.matchAll(/inputmode="([^"]*)"/gi)].map(([, keys]) => keys)
  )
}

it("has number keys on a phone, and all keys where a minus may be typed", () => {
  expect(keysFrom(0)).toEqual(new Set(["decimal"]))
  expect(keysFrom(-1)).toEqual(new Set(["text"]))
})
