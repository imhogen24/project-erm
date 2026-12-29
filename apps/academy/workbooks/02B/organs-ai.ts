import type { CheckKind, ScreenAiCheck } from "@/lib/ai-check"
import { FUNCTION_STRUCTURE, ORGANS } from "@/lib/tool-id"

// AI-04 rules for P4.4-4.5 Organ & Topology (02B-P4.4-4.5).
// Pure functions: checks that organs that must pass on force, material or a signal
// name the surface or part where they meet. Never changes any cell.

export const NOTHING_JOINS_THESE_TWO = "nothing_joins_these_two"

export const organsKinds = {
  [NOTHING_JOINS_THESE_TWO]: {
    name: "Nothing joins these two",
    fallback:
      "These two must meet somewhere. Name the surface or part that joins them.",
    noteOnly: true,
  },
} as const satisfies Record<string, CheckKind>

export const organsAiCheck: ScreenAiCheck = {
  toolId: ORGANS,
  tables: {
    organs: {
      sent: ["id", "name", "functions", "zone", "surfaces", "rule", "sourcing"],
      editable: [],
    },
  },
  otherScreens: [
    {
      toolId: FUNCTION_STRUCTURE,
      tables: {
        functions: ["id", "name"],
        evokedFunctions: ["id", "name"],
      },
    },
  ],
  kinds: [NOTHING_JOINS_THESE_TWO],
  instructions: `Check pairs of organs on this screen for:
- nothing_joins_these_two: two organs must pass on force, material or a signal according to their functions, and neither row's Action Surfaces & Interfaces names the part or surface where they meet. Set table to "organs", row and secondRow to the two distinct organ IDs, cells to [{ cell: "surfaces", value: null }], and mode to "note".

Never propose changing any cell. Always set mode to "note" and value to null.`,
  checkSuggestion: (suggestion) => {
    if (suggestion.kind !== NOTHING_JOINS_THESE_TWO) {
      return "drop"
    }

    if (
      suggestion.tableKey !== "organs" ||
      suggestion.rowId === null ||
      suggestion.secondRowId === null ||
      suggestion.secondRowId === suggestion.rowId ||
      !("surfaces" in suggestion.held)
    ) {
      return "drop"
    }

    return "note"
  },
  warnings: {
    sentText:
      "The organs (without Frozen?) and the IDs and names of the functions are sent to Anthropic, an AI service.",
    find: () => [],
  },
}
