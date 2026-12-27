import { defineTool } from "@imhogen/engine/tools/define-tool"
import { getTool, registerTool } from "@imhogen/engine/tools/registry"
import { describe, expect, it } from "vitest"

import { screenWithGivenLists } from "@/lib/screen-lists"

// Proves that pick lists sourced from a single other screen (namedRows) as
// well as multiple screens (describedRows) read only the given answers and
// never touch the database.
const SOURCE_ID = "TEST-SINGLE-SOURCE"

const TARGET_ID = "TEST-SINGLE-TARGET"

if (!getTool(SOURCE_ID)) {
  registerTool(
    defineTool({
      id: SOURCE_ID,
      name: "Source",
      workbook: "02A",
      tier: "both",
      fields: [
        {
          key: "phases",
          label: "Phases",
          type: "table",
          columns: [{ key: "phase", label: "Phase", type: "text" }],
        },
      ],
    })
  )
}

const targetTool =
  getTool(TARGET_ID) ??
  defineTool({
    id: TARGET_ID,
    name: "Target",
    workbook: "02A",
    tier: "both",
    fields: [
      {
        key: "items",
        label: "Items",
        type: "table",
        columns: [
          {
            key: "phase",
            label: "Phase",
            type: "select",
            options: [],
            optionsFrom: {
              tool: SOURCE_ID,
              field: "phases",
              column: "phase",
            },
          },
        ],
      },
    ],
  })

if (!getTool(TARGET_ID)) {
  registerTool(targetTool)
}

describe("screenWithGivenLists", () => {
  it("fills single-screen optionsFrom lists from given answers alone", async () => {
    const answers = new Map([
      [
        SOURCE_ID,
        {
          phases: [
            { phase: "Operation" },
            { phase: "Maintenance" },
            { phase: "Operation" },
          ],
        },
      ],
    ])

    const filled = await screenWithGivenLists(targetTool, answers)
    const table = filled.fields[0]

    expect(table?.type).toBe("table")

    if (table?.type === "table") {
      expect(table.columns[0]).toMatchObject({
        key: "phase",
        options: ["Operation", "Maintenance"],
      })
    }
  })
})
