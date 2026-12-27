import type { JsonObject } from "@imhogen/engine/db/schema"
import type { FieldError } from "@imhogen/engine/records/validate"

import { nothingAround, type Around } from "@/lib/around"
import {
  choiceProblems,
  choiceValues,
  synthesisProblems,
  synthesisValues,
  winnerValues,
} from "@/lib/concept-choice"
import {
  functionProblems,
  functionValues,
  matrixProblems,
  matrixValues,
  organValues,
  transformationProblems,
} from "@/lib/concept-work"
import { planTotals, weekProblems } from "@/lib/cycle-plan"
import { gembaTotals, scopeTotals } from "@/lib/process-map"
import {
  requirementTotals,
  specificationProblems,
  specificationTotals,
} from "@/lib/spec-totals"
import { contextTotals, problemTotals } from "@/workbooks/04A/settled-rows"
import {
  BELIEVE_AND_PUGH,
  CONCEPT_SYNTHESIS,
  CYCLE_PLAN,
  ENV_REG_REQS,
  EQUIPMENT_LIST,
  FUNCTION_STRUCTURE,
  GEMBA_AND_ISSUES,
  LIFE_PHASE_REQS,
  MASTER_SPEC,
  MORPH_MATRIX,
  ORGANS,
  SCOPE_AND_SIPOC,
  PROBLEM_FILTER,
  STAKEHOLDER_CONTEXT,
  SYSTEM_REQS,
  TRANSFORMATION,
} from "@/lib/tool-id"
import { equipmentProblems } from "@/workbooks/03D/equipment"

// What Academy works out of a screen beyond its tables' own cells, as it is
// typed. The stage that builds a screen with sums or rules of its own adds it.

type Work = {
  // The totals under a table, and a table's rows with the cells the app fills in.
  totals?: (values: JsonObject, around: Around) => JsonObject
  problems?: (values: JsonObject, around: Around) => FieldError[]
}

const works = new Map<string, Work>([
  [LIFE_PHASE_REQS, { totals: requirementTotals }],
  [SYSTEM_REQS, { totals: requirementTotals }],
  [ENV_REG_REQS, { totals: requirementTotals }],
  [
    MASTER_SPEC,
    { totals: specificationTotals, problems: specificationProblems },
  ],
  [CYCLE_PLAN, { totals: planTotals, problems: weekProblems }],
  [TRANSFORMATION, { problems: transformationProblems }],
  [FUNCTION_STRUCTURE, { totals: functionValues, problems: functionProblems }],
  [MORPH_MATRIX, { totals: matrixValues, problems: matrixProblems }],
  [CONCEPT_SYNTHESIS, { totals: synthesisValues, problems: synthesisProblems }],
  [BELIEVE_AND_PUGH, { totals: choiceValues, problems: choiceProblems }],
  [
    ORGANS,
    {
      totals: (values, around) => ({
        ...winnerValues(values, around),
        ...organValues(values),
      }),
    },
  ],
  [SCOPE_AND_SIPOC, { totals: scopeTotals }],
  [GEMBA_AND_ISSUES, { totals: gembaTotals }],
  [EQUIPMENT_LIST, { totals: () => ({}), problems: equipmentProblems }],
  [PROBLEM_FILTER, { totals: problemTotals }],
  [STAKEHOLDER_CONTEXT, { totals: contextTotals }],
])

export const hasLiveValues = (toolId: string) => works.has(toolId)

// `around` holds what a screen reads beside its own answers (lib/around.ts).
export const liveValues = (
  toolId: string,
  values: JsonObject,
  around = nothingAround
): JsonObject | undefined => works.get(toolId)?.totals?.(values, around)

// What is wrong beyond the fields' own rules. The page shows it under the cell,
// and the server refuses to submit it (lib/tools.ts).
export const problemsIn = (
  toolId: string,
  values: JsonObject,
  around = nothingAround
): FieldError[] => works.get(toolId)?.problems?.(values, around) ?? []
