import { gridNumber, itemGridOf } from "@imhogen/engine/fields/item-grid"
import { defineTool } from "@imhogen/engine/tools/define-tool"

import { numberOf, textOf } from "@/lib/cell-values"
import { tableOf } from "@/lib/gate"
import type { ScreenAiRules, ScreenWarning } from "@/lib/screen-ai/types"

// A made-up screen and rules file for testing every feature of the shared screen AI
// helper: a row warning, a grid warning, a table warning, two warnings of one kind on
// one table, a second row, a worked result and a project limit, a warning with advice
// of its own, a warning wanting no AI advice, refused words, and a further check that
// drops a note whose Why was refused.

export const FAKE_TOOL_ID = "TEST-AI-1"

export const fakeScreenTool = defineTool({
  id: FAKE_TOOL_ID,
  name: "Test Engineering Screen",
  workbook: "02D",
  tier: "both",
  fields: [
    {
      key: "units",
      label: "Process units",
      type: "table",
      columns: [
        {
          key: "id",
          label: "Unit ID",
          type: "text",
          numbered: { prefix: "U-", digits: 1, keptIn: "lastUnit" },
        },
        { key: "name", label: "Name", type: "text" },
        { key: "imbalance", label: "Imbalance (%)", type: "number" },
        { key: "note", label: "Notes", type: "text" },
      ],
    },
    {
      key: "lastUnit",
      label: "Last unit number",
      type: "number",
      systemFilled: true,
      hidden: true,
    },
    {
      key: "refs",
      label: "Reference rows",
      type: "table",
      columns: [
        { key: "id", label: "Ref ID", type: "text" },
        { key: "summary", label: "Summary", type: "text" },
      ],
    },
    {
      key: "scores",
      label: "Score grid",
      type: "itemGrid",
      itemsFrom: { field: "units", column: "id", describedBy: "name" },
      itemName: "unit",
      rowName: { one: "criterion", many: "criteria" },
      rows: { fixed: ["Mass", "Cost"] },
      cells: [
        {
          key: "score",
          label: "Score",
          type: "number",
          min: 0,
          max: 10,
          decimals: 0,
        },
      ],
    },
  ],
})

export const fakeScreenRules: ScreenAiRules = {
  toolId: FAKE_TOOL_ID,
  sentText: "Test material is sent to Anthropic.",
  warningKinds: [
    {
      id: "row_high",
      name: "Imbalance too high",
      advice: "Kind default advice for row imbalance.",
    },
    {
      id: "table_balance",
      name: "Unit balance open",
      advice: "Kind default advice for table balance.",
    },
    {
      id: "grid_confident",
      name: "Score looks overconfident",
      advice: "Kind default advice for grid score.",
    },
    {
      id: "no_ai_kind",
      name: "App-only warning",
      advice: "Only the app gives advice here.",
    },
  ],
  askNotes: true,
  noteKinds: [
    {
      id: "row_high",
      name: "Imbalance too high",
      defaultWhy: "Default why for imbalance note.",
    },
    {
      id: "vague_note",
      name: "Check wording",
      defaultWhy: "This note needs a clearer reason.",
    },
    {
      id: "requires_why",
      name: "Needs explanation",
      defaultWhy: "Fallback why.",
    },
  ],
  refusedWords: ["safe", "winner"],
  warnings: ({ values, around }) => {
    const limit = around.limits.mesh_change_limit ?? 5
    const units = tableOf(values, "units")
    const out: ScreenWarning[] = []

    for (const row of units) {
      const id = textOf(row.id)
      const imbalance = numberOf(row.imbalance)

      if (id && imbalance !== undefined && imbalance > limit) {
        // Row warning with a second row in another table, and custom own advice on U-OWN.
        out.push({
          kind: "row_high",
          place: {
            type: "rowCell",
            field: "units",
            rowId: id,
            column: "imbalance",
            secondRow: { field: "refs", rowId: "REF-1", label: "REF-1" },
          },
          key: id,
          sentence: `${id} imbalance is ${imbalance}%. Limit is ${limit}%.`,
          advice:
            id === "U-OWN"
              ? "Own advice for U-OWN in place of the kind."
              : undefined,
        })

        // Two warnings of one kind on one table (same kind + same table place, distinct keys).
        out.push({
          kind: "table_balance",
          place: { type: "table", field: "units" },
          key: id,
          sentence: `${id} balance is off by ${imbalance}%.`,
          watchedCells: { imbalance: String(imbalance) },
        })
      }

      if (id === "U-NOAI" && imbalance !== undefined && imbalance > limit) {
        out.push({
          kind: "no_ai_kind",
          place: {
            type: "rowCell",
            field: "units",
            rowId: id,
            column: "imbalance",
          },
          key: `${id}-noai`,
          sentence: `${id} triggers an app-only check (${imbalance}%).`,
          noAiAdvice: true,
        })
      }
    }

    // The rows of a grid with fixed rows are "1", "2" and so on.
    const score = gridNumber(
      itemGridOf(values.scores).cells["U-1"]?.["1"]?.score
    )

    if (score !== undefined && score >= 10) {
      out.push({
        kind: "grid_confident",
        place: {
          type: "gridCell",
          field: "scores",
          itemId: "U-1",
          rowId: "1",
          column: "score",
        },
        key: "U-1:1",
        sentence: `U-1 on mass scored ${score}.`,
      })
    }

    return out
  },
  material: ({ values, around }) => {
    const limit = around.limits.mesh_change_limit ?? 5
    const units = tableOf(values, "units")

    return {
      sections: [
        {
          title: "Process units",
          rows: units.map((row) => {
            const id = textOf(row.id)
            const imbalance = numberOf(row.imbalance)

            return {
              heading: id || "Unit",
              studentCells: [
                { label: "Unit ID", value: id },
                { label: "Name", value: textOf(row.name) },
                {
                  label: "Imbalance (%)",
                  value: imbalance === undefined ? "" : String(imbalance),
                },
                { label: "Notes", value: textOf(row.note) },
              ],
              results: [
                {
                  label: "Computed Margin",
                  value:
                    imbalance === undefined
                      ? "-"
                      : `${(limit - imbalance).toFixed(2)}%`,
                },
              ],
            }
          }),
        },
      ],
      results: [{ label: "Overall Status", value: "Worked result 42.5%" }],
      limits: [{ label: "Imbalance limit", value: `${limit}%` }],
    }
  },
  // Drops "requires_why" notes when their Why was refused for any reason.
  checkNote: (note) => {
    if (note.kind === "requires_why" && note.whyRefused) {
      return false
    }

    return true
  },
}
