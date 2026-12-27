import type { JsonObject } from "@imhogen/engine/db/schema"
import type { FieldError } from "@imhogen/engine/records/validate"

import { planTotals, weekProblems } from "@/lib/cycle-plan"
import {
  requirementTotals,
  specificationProblems,
  specificationTotals,
} from "@/lib/spec-totals"
import { contextTotals, problemTotals } from "@/workbooks/04A/settled-rows"
import {
  CYCLE_PLAN,
  ENV_REG_REQS,
  LIFE_PHASE_REQS,
  MASTER_SPEC,
  PROBLEM_FILTER,
  STAKEHOLDER_CONTEXT,
  SYSTEM_REQS,
} from "@/lib/tool-id"

// What Academy works out of a screen beyond its tables' own cells, as it is
// typed. The stage that builds a screen with sums or rules of its own adds it.

type Work = {
  totals: (values: JsonObject) => JsonObject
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
  [PROBLEM_FILTER, { totals: problemTotals }],
  [STAKEHOLDER_CONTEXT, { totals: contextTotals }],
])

export const hasLiveValues = (toolId: string) => works.has(toolId)

export const liveValues = (
  toolId: string,
  values: JsonObject
): JsonObject | undefined => works.get(toolId)?.totals(values)

// What is wrong beyond the fields' own rules. The page shows it under the cell,
// and the server refuses to submit it (lib/tools.ts).
export const problemsIn = (toolId: string, values: JsonObject): FieldError[] =>
  works.get(toolId)?.problems?.(values) ?? []
