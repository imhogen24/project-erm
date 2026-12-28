import { describe, expect, it } from "vitest"

import "../testing/test-app"

import { sectionsOf } from "../pdf/record-document"
import { toolAsShown } from "../records/shown-fields"
import { defineTool } from "./define-tool"
import { usedFields } from "./used-fields"

describe("hidden inherited fields", () => {
  const tool = defineTool({
    id: "T-HIDDEN",
    name: "Hidden Inherited",
    workbook: "book1",
    tier: "both",
    fields: [
      {
        key: "note",
        label: "Note",
        type: "text",
      },
      {
        key: "copied",
        label: "Copied table",
        type: "table",
        inherited: { tool: "T-SOURCE", field: "rows" },
        hidden: true,
        columns: [{ key: "id", label: "ID", type: "text" }],
      },
    ],
  })

  it("allows an inherited field to be hidden, and still refuses a hidden written field", () => {
    expect(tool.fields.find(({ key }) => key === "copied")).toMatchObject({
      inherited: { tool: "T-SOURCE", field: "rows" },
      hidden: true,
    })

    expect(() =>
      defineTool({
        id: "T-BAD-HIDDEN",
        name: "Bad Hidden",
        workbook: "book1",
        tier: "both",
        fields: [
          {
            key: "secret",
            label: "Secret",
            type: "text",
            hidden: true,
          },
        ],
      })
    ).toThrow(/hidden/)
  })

  it("leaves a hidden inherited field out of the shown tool and the PDF, while usedFields finds its source", () => {
    const shown = toolAsShown(tool, { client: false })

    expect(shown.fields.map(({ key }) => key)).toEqual(["note"])

    const sections = sectionsOf(tool, {
      note: "Checked",
      copied: [{ id: "MM-1" }],
    })

    expect(JSON.stringify(sections)).not.toContain("Copied table")
    expect(JSON.stringify(sections)).not.toContain("MM-1")
    expect(usedFields(tool)).toEqual([{ tool: "T-SOURCE", field: "rows" }])
  })
})
