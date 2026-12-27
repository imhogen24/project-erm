import type { JsonObject } from "@imhogen/engine/db/schema"
import type { FieldError } from "@imhogen/engine/records/validate"

import {
  functionProblems,
  functionValues,
  matrixProblems,
  matrixValues,
  organValues,
  transformationProblems,
} from "@/lib/concept-work"
import { chapterProblems } from "@/lib/chapter-problems"
import { planTotals, weekProblems } from "@/lib/cycle-plan"
import { gembaTotals, scopeTotals } from "@/lib/process-map"
import {
  requirementTotals,
  specificationProblems,
  specificationTotals,
} from "@/lib/spec-totals"
import { allChapters } from "@/lib/thesis"
import { contextTotals, problemTotals } from "@/workbooks/04A/settled-rows"
import {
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
  totals?: (values: JsonObject) => JsonObject
  problems?: (values: JsonObject) => FieldError[]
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
  [ORGANS, { totals: organValues }],
  [SCOPE_AND_SIPOC, { totals: scopeTotals }],
  [GEMBA_AND_ISSUES, { totals: gembaTotals }],
  [EQUIPMENT_LIST, { totals: () => ({}), problems: equipmentProblems }],
  ...allChapters.map(({ toolId }): [string, Work] => [
    toolId,
    { problems: chapterProblems },
  ]),
  [PROBLEM_FILTER, { totals: problemTotals }],
  [STAKEHOLDER_CONTEXT, { totals: contextTotals }],
])

export const hasLiveValues = (toolId: string) => works.has(toolId)

export const liveValues = (
  toolId: string,
  values: JsonObject
): JsonObject | undefined => works.get(toolId)?.totals?.(values)

// What is wrong beyond the fields' own rules. The page shows it under the cell,
// and the server refuses to submit it (lib/tools.ts).
export const problemsIn = (toolId: string, values: JsonObject): FieldError[] =>
  works.get(toolId)?.problems?.(values) ?? []
