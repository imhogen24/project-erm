import type {
  AlsoSent,
  CheckKind,
  ScreenAiCheck,
  ScreenAnswers,
} from "@/lib/ai-check"
import { designLoadsAlsoSent } from "@/lib/ai-load-helpers"
import { rounded } from "@/lib/project-limits"
import { CONSTR_REQS } from "@/lib/tool-id"

// AI-04 rules for P5a.1-2 Constr Reqs & Loads (02C-P5a.1-2).
// Pure functions: checks requirement tolerances and dynamic factors against duty conditions.
// Never changes any cell.

export const TOLERANCE_FOR_SOMETHING_ELSE = "tolerance_for_something_else"

export const FACTOR_DOES_NOT_FIT_DUTY = "factor_does_not_fit_duty"

const MINIMUM_DYNAMIC_FACTOR = 1.5

export const constrReqsLoadsKinds = {
  [TOLERANCE_FOR_SOMETHING_ELSE]: {
    name: "Tolerance for something else",
    fallback: "This does not say when the requirement is met.",
    noteOnly: true,
  },
  [FACTOR_DOES_NOT_FIT_DUTY]: {
    name: "Factor does not fit the duty",
    fallback:
      "A shock or a repeated load needs a higher factor than a resting one.",
    noteOnly: true,
  },
} as const satisfies Record<string, CheckKind>

function constrReqsLoadsAlsoSent({ values }: ScreenAnswers): AlsoSent {
  return {
    results: [designLoadsAlsoSent(values)],
  }
}

export const constrReqsLoadsAiCheck: ScreenAiCheck = {
  toolId: CONSTR_REQS,
  tables: {
    requirements: {
      sent: [
        "id",
        "group",
        "statement",
        "links",
        "propertyClass",
        "tolerance",
        "priority",
        "method",
      ],
      editable: [],
    },
    loads: {
      sent: [
        "id",
        "loadCase",
        "assembly",
        "nominal",
        "factor",
        "unit",
        "basis",
        "status",
      ],
      editable: [],
    },
  },
  alsoSent: constrReqsLoadsAlsoSent,
  kinds: [TOLERANCE_FOR_SOMETHING_ELSE, FACTOR_DOES_NOT_FIT_DUTY],
  instructions: `Check the requirements and loads on this screen for:
- tolerance_for_something_else: on table "requirements", cell "tolerance", when Tolerance / Target says nothing about what the Requirement Statement asks (for example a surface finish tolerance on a flow rate requirement).
- factor_does_not_fit_duty: on table "loads", cell "factor", when the Load Case / Duty Condition or Basis describes a shock, impact or repeated/fatigue load but Dyn Factor is below 1.5 (as for a resting static load).

Never propose changing any cell. Always set mode to "note" and value to null.`,
  checkSuggestion: (suggestion, { sent }) => {
    if (suggestion.kind === TOLERANCE_FOR_SOMETHING_ELSE) {
      return suggestion.tableKey === "requirements" &&
        suggestion.rowId !== null &&
        suggestion.secondRowId === null &&
        "tolerance" in suggestion.held
        ? "note"
        : "drop"
    }

    if (suggestion.kind === FACTOR_DOES_NOT_FIT_DUTY) {
      if (
        suggestion.tableKey !== "loads" ||
        suggestion.rowId === null ||
        suggestion.secondRowId !== null ||
        !("factor" in suggestion.held)
      ) {
        return "drop"
      }

      const row = (sent.screen.tables.loads ?? []).find(
        ({ key }) => key === suggestion.rowId
      )

      const factor = Number(row?.cells.factor)

      if (
        !row ||
        !Number.isFinite(factor) ||
        rounded(factor) >= MINIMUM_DYNAMIC_FACTOR
      ) {
        return "drop"
      }

      return "note"
    }

    return "drop"
  },
  warnings: {
    sentText:
      "The constructional requirements (without Complete?) and design loads (with Design Load) are sent to Anthropic, an AI service.",
    find: () => [],
  },
}
