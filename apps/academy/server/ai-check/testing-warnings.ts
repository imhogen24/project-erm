import { gridNumber, itemGridOf } from "@imhogen/engine/fields/item-grid"
import { defineTool } from "@imhogen/engine/tools/define-tool"

import type {
  ScreenAnswers,
  ScreenWarning,
  WorkbookAiCheck,
} from "@/lib/ai-check"
import { numberOf, textOf } from "@/lib/cell-values"
import { tableOf } from "@/lib/gate"

// A made-up screen and rules file for testing every feature of the warnings of a screen: a row warning, a grid warning, a table warning, two warnings of one kind on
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

function fakeWarnings({ values, around }: ScreenAnswers): ScreenWarning[] {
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
  const score = gridNumber(itemGridOf(values.scores).cells["U-1"]?.["1"]?.score)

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
}

export const fakeCheck: WorkbookAiCheck = {
  kinds: {
    row_high: {
      name: "Imbalance too high",
      fallback: "Kind default advice for row imbalance.",
    },
    table_balance: {
      name: "Unit balance open",
      fallback: "Kind default advice for table balance.",
    },
    grid_confident: {
      name: "Score looks overconfident",
      fallback: "Kind default advice for grid score.",
    },
    no_ai_kind: {
      name: "App-only warning",
      fallback: "Only the app gives advice here.",
    },
    vague_note: {
      name: "Check wording",
      fallback: "This note needs a clearer reason.",
    },
    requires_why: { name: "Needs explanation", fallback: "Fallback why." },
  },
  screens: {
    [FAKE_TOOL_ID]: {
      toolId: FAKE_TOOL_ID,
      tables: {
        units: { sent: ["id", "name", "imbalance", "note"], editable: [] },
        refs: { sent: ["id", "summary"], editable: [] },
      },
      kinds: ["row_high", "no_ai_kind", "vague_note", "requires_why"],
      instructions: "Look for notes that name no cause.",
      refusedWords: ["safe", "winner"],
      alsoSent: ({ values, around }) => {
        const limit = around.limits.mesh_change_limit ?? 5

        return {
          results: [
            {
              title: "Margins",
              rows: tableOf(values, "units").map((row) => {
                const imbalance = numberOf(row.imbalance)

                return {
                  heading: textOf(row.id) ?? "",
                  entries: [
                    {
                      label: "Computed Margin",
                      value:
                        imbalance === undefined
                          ? undefined
                          : `${(limit - imbalance).toFixed(2)}%`,
                    },
                  ],
                }
              }),
            },
            {
              title: "Whole line",
              rows: [
                {
                  heading: "Line",
                  entries: [
                    { label: "Overall Status", value: "Worked result 42.5%" },
                  ],
                },
              ],
            },
          ],
          limits: [{ label: "Imbalance limit", value: `${limit}%` }],
        }
      },
      // Without a Why of its own, a requires_why says nothing.
      checkSuggestion: ({ kind }, { isWhyRefused }) =>
        kind === "requires_why" && isWhyRefused ? "drop" : "keep",
      warnings: {
        sentText: "Test material is sent to Anthropic.",
        find: fakeWarnings,
      },
    },
  },
}
