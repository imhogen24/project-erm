import type { Column, TableField } from "@imhogen/engine/tools/define-tool"

import type { LimitKey } from "@/lib/project-limits"
import { phaseTitle, routes } from "@/lib/project-routes"

// The four tables of 04A as data, with when a row of each is settled. The page
// counts the rows as they are typed and the checks count the saved ones
// (settled-rows.ts), so nothing here needs the server.

const LEVELS = ["Critical", "High", "Medium", "Low"]

const YES = "Yes"

const NO = "No"

const OPEN = "Open"

const text = (key: string, label: string): Column => ({
  key,
  label,
  type: "text",
  required: true,
})

const longText = (key: string, label: string): Column => ({
  key,
  label,
  type: "longText",
  required: true,
})

const list = (
  key: string,
  label: string,
  options: string[],
  startsAs?: string
): Column => ({
  key,
  label,
  type: "select",
  options,
  required: true,
  ...(startsAs !== undefined && { startsAs }),
})

const keptId = (label: string, prefix: string, keptIn: string): Column => ({
  key: "id",
  label,
  type: "text",
  numbered: { prefix, digits: 2, keptIn },
})

// A table whose rows people add, and what makes a finished row of it settled.
export type RegisterTable = {
  // The fewest rows it may have, and the empty rows it opens on. With `limit`, this
  // is what the limit starts on, and the project's own number counts.
  least: number
  limit?: LimitKey
  // "Only 2 of 3 problems are complete."
  plural: string
  settledWhen: Readonly<Record<string, string>>
  // The count under the table.
  count: { key: string; label: string }
  field: TableField
}

const register = ({
  key,
  label,
  columns,
  ...rest
}: Omit<RegisterTable, "field"> & {
  key: string
  label: string
  columns: Column[]
}): RegisterTable => ({
  ...rest,
  field: {
    key,
    label,
    type: "table",
    required: true,
    startsWithRow: rest.least,
    // One that is a limit is set as the screen is read (lib/limited-rows.ts).
    ...(!rest.limit && { leastRows: rest.least }),
    confirmRemove: true,
    columns,
  },
})

const LEAST_PROBLEMS = 3

export const problems = register({
  key: "problems",
  label: "Problem statement & solution-bias separation register",
  least: LEAST_PROBLEMS,
  limit: "min_problems",
  plural: "problems",
  settledWhen: { biasRemoved: YES, status: "Verified" },
  count: { key: "settledProblems", label: "Problems free of bias" },
  columns: [
    keptId("Prob ID", "PRB-", "lastProblem"),
    longText("symptom", "Observed Symptom / Consequence"),
    longText("need", "Underlying Need / Root Problem"),
    {
      ...longText("solution", "Premature Solution Assumed (To Strip)"),
      placeholders: Array.from(
        { length: LEAST_PROBLEMS },
        () => "A solution, or None"
      ),
    },
    list("biasRemoved", "Bias Removed?", [YES, NO], NO),
    text("evidenceGap", "Primary Evidence Gap"),
    list("severity", "Severity", LEVELS),
    list("status", "Status", ["Verified", OPEN], OPEN),
  ],
})

// P2 to P7: a gap is closed after this phase and before the thesis.
const laterPhases = routes["AC-RD"].phases.filter(
  ({ number }) => number >= 2 && number <= 7
)

export const gaps = register({
  key: "gaps",
  label: "Knowledge & evidence gap register",
  least: 3,
  plural: "gaps",
  settledWhen: { status: "Mapped" },
  count: { key: "settledGaps", label: "Gaps mapped" },
  columns: [
    keptId("Gap ID", "GAP-", "lastGap"),
    {
      key: "problems",
      label: "Linked Problem",
      type: "select",
      multiple: true,
      options: [],
      optionsFrom: [{ field: "problems", column: "id", describedBy: "need" }],
      required: true,
    },
    longText("description", "Knowledge / Evidence Gap Description"),
    text("evidenceType", "Required Evidence Type"),
    {
      key: "targetPhases",
      label: "Target Phase",
      type: "select",
      multiple: true,
      options: laterPhases.map(({ number }) => `P${number}`),
      optionNames: Object.fromEntries(
        laterPhases.map((phase) => [`P${phase.number}`, phaseTitle(phase)])
      ),
      required: true,
    },
    text("risk", "Risk if Unresolved"),
    list("priority", "Priority", LEVELS),
    list("status", "Status", ["Mapped", OPEN], OPEN),
  ],
})

export const stakeholders = register({
  key: "stakeholders",
  label: "Stakeholder & clarification authority map",
  least: 4,
  limit: "min_stakeholders",
  plural: "stakeholders",
  settledWhen: { consulted: YES, alignment: "Aligned" },
  count: { key: "settledStakeholders", label: "Stakeholders aligned" },
  columns: [
    keptId("STK ID", "STK-", "lastStakeholder"),
    text("stakeholder", "Stakeholder / Role"),
    text("authority", "Authority Level"),
    longText("clarification", "Information / Clarification Provided"),
    text("engagement", "Engagement"),
    list("consulted", "Consulted?", [YES, NO], NO),
    // A note for the team. It gives nobody a right in the app.
    list("signOff", "Sign-Off Req?", [YES, NO]),
    list("alignment", "Alignment", ["Aligned", "Pending"], "Pending"),
  ],
})

export const boundaries = register({
  key: "boundaries",
  label: "Scope boundaries, assumptions & downstream exclusions",
  least: 4,
  plural: "boundaries",
  settledWhen: { locked: YES, status: "Confirmed" },
  count: { key: "settledBoundaries", label: "Boundaries locked" },
  columns: [
    keptId("Bnd ID", "BND-", "lastBoundary"),
    text("category", "Boundary / Assumption Category"),
    longText("included", "Included in Research Scope"),
    longText("excluded", "Explicitly Excluded"),
    text("constraint", "Key Constraint"),
    text("source", "Source"),
    list("locked", "Locked?", [YES, NO], NO),
    list("status", "Status", ["Confirmed", OPEN], OPEN),
  ],
})
