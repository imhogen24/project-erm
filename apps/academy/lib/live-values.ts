import type { JsonObject } from "@imhogen/engine/db/schema"
import type { FieldError } from "@imhogen/engine/records/validate"

import { planTotals, weekProblems } from "@/lib/cycle-plan"
import { CYCLE_PLAN } from "@/lib/tool-id"

// What Academy works out of a screen beyond its tables' own cells, as it is
// typed. The stage that builds a screen with sums or rules of its own adds it.

export const hasLiveValues = (toolId: string) => toolId === CYCLE_PLAN

export const liveValues = (
  toolId: string,
  values: JsonObject
): JsonObject | undefined =>
  toolId === CYCLE_PLAN ? planTotals(values) : undefined

// What is wrong beyond the fields' own rules. The page shows it under the cell,
// and the server refuses to submit it (lib/tools.ts).
export const problemsIn = (toolId: string, values: JsonObject): FieldError[] =>
  toolId === CYCLE_PLAN ? weekProblems(values) : []
