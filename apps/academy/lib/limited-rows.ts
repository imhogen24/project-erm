import type { JsonObject } from "@imhogen/engine/db/schema"
import { tooFewRows } from "@imhogen/engine/fields/own-rows"
import type { FieldError } from "@imhogen/engine/records/validate"
import type { ToolDefinition } from "@imhogen/engine/tools/define-tool"

import { tableOf } from "@/lib/gate"
import type { LimitKey, LimitsNow } from "@/lib/project-limits"
import {
  CAPACITY_BASIS,
  CRITERIA_AND_WEIGHTS,
  DOE_PLAN,
  EVIDENCE_AND_PRIOR_ART,
  FIELD_LOG,
  INSTRUMENT_LOG,
  PROBLEM_FILTER,
  REQS_AND_CONSTRAINTS,
  RESEARCH_AIMS,
  SCOPE_AND_TWI,
  SOP_RELEASE,
  SEARCH_STRATEGY,
  SOURCE_SCREENING,
  STAKEHOLDER_CONTEXT,
  SUBSYSTEMS_AND_TRL,
  TECH_REGISTRY,
  TRIAL_LOG,
} from "@/lib/tool-id"
import { corrections } from "@/workbooks/03G/release-tables"
import { steps } from "@/workbooks/03G/scope-tables"
import { questions } from "@/workbooks/04A/inquiry-tables"
import { problems, stakeholders } from "@/workbooks/04A/tables"
import { instruments } from "@/workbooks/04B/instrument-table"
import { readings } from "@/workbooks/04B/reading-table"
import { evidence } from "@/workbooks/04C/evidence-tables"
import { searches } from "@/workbooks/04C/search-tables"
import { sources } from "@/workbooks/04C/source-table"
import { alternatives, criteria } from "@/workbooks/04D/tables"
import { requirements } from "@/workbooks/04E/requirement-tables"
import { subsystems } from "@/workbooks/04E/subsystem-tables"
import { runs } from "@/workbooks/04F/doe-tables"
import { trialsTable } from "@/workbooks/04G/trial-tables"
import type { RegisterTable } from "@/workbooks/settled-tables"

const limitsOfRows = ({
  field,
  limit,
}: Pick<RegisterTable, "field" | "limit">) =>
  limit ? { [field.key]: limit } : {}

// The tables whose least number of rows is a limit of the project, by their screen
// and their field. Their definition has no `leastRows`: it is the same for every
// project.
const limited = new Map<string, Readonly<Record<string, LimitKey>>>([
  [CAPACITY_BASIS, { stations: "min_workstations" }],
  [SCOPE_AND_TWI, limitsOfRows(steps)],
  [SOP_RELEASE, limitsOfRows(corrections)],
  [PROBLEM_FILTER, limitsOfRows(problems)],
  [STAKEHOLDER_CONTEXT, limitsOfRows(stakeholders)],
  [RESEARCH_AIMS, limitsOfRows(questions)],
  [INSTRUMENT_LOG, limitsOfRows(instruments)],
  [FIELD_LOG, limitsOfRows(readings)],
  [SEARCH_STRATEGY, limitsOfRows(searches)],
  [SOURCE_SCREENING, limitsOfRows(sources)],
  [EVIDENCE_AND_PRIOR_ART, limitsOfRows(evidence)],
  [CRITERIA_AND_WEIGHTS, limitsOfRows(criteria)],
  [TECH_REGISTRY, limitsOfRows(alternatives)],
  [REQS_AND_CONSTRAINTS, limitsOfRows(requirements)],
  [SUBSYSTEMS_AND_TRL, limitsOfRows(subsystems)],
  [DOE_PLAN, limitsOfRows(runs)],
  [TRIAL_LOG, { [trialsTable.key]: "min_trial_runs" }],
])

// The screen with those numbers in, so its page says "Add at least 4 rows." as any
// other does.
export function withLimitedRows(
  tool: ToolDefinition,
  limits: LimitsNow
): ToolDefinition {
  const tables = limited.get(tool.id)

  if (!tables) {
    return tool
  }

  return {
    ...tool,
    fields: tool.fields.map((field) => {
      const key = tables[field.key]
      const least = key && limits[key]

      return field.type === "table" && least
        ? { ...field, leastRows: least }
        : field
    }),
  }
}

// The same on the server, which judges a record by the definition alone.
export const limitedRowProblems = (
  toolId: string,
  payload: JsonObject,
  limits: LimitsNow
): FieldError[] =>
  Object.entries(limited.get(toolId) ?? {}).flatMap(([field, key]) => {
    const least = limits[key]

    return least !== null && tableOf(payload, field).length < least
      ? [{ field, message: tooFewRows({ leastRows: least }) }]
      : []
  })
