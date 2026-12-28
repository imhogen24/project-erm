import type { JsonObject } from "@imhogen/engine/db/schema"
import type { FieldError } from "@imhogen/engine/records/validate"
import { z } from "zod"

import { tableOf } from "@/lib/gate"
import {
  CRITERIA_AND_WEIGHTS,
  EVIDENCE_AND_PRIOR_ART,
  RESEARCH_AIMS,
  TECH_REGISTRY,
} from "@/lib/tool-id"

import {
  keptId,
  list,
  longText,
  NO,
  register,
  text,
  YES,
} from "../settled-tables"

// The two tables of P5.1 as data, and what is wrong in one of their rows. What they add
// up to is in feasibility.ts.

export const MET = "Met"

export const CONDITIONAL = "Conditional"

export const NOT_MET = "Not Met"

export const UNVERIFIED = "Unverified"

export const PRIMARY = "Primary"

export const BASELINE = "Baseline"

export const MORE_THAN_0 = "This must be more than 0."

const amountIn = z.number().optional().catch(undefined)

export const requirements = register({
  key: "requirements",
  label: "Mandatory feasibility requirements & operating constraints",
  least: 6,
  limit: "min_feasibility_requirements",
  plural: "requirements",
  settledWhen: {},
  earlierScreens: [RESEARCH_AIMS, EVIDENCE_AND_PRIOR_ART, CRITERIA_AND_WEIGHTS],
  count: { key: "metOrConditional", label: "Met or conditional" },
  columns: [
    keptId("Req ID", "REQ-", "lastRequirement"),
    text("dimension", "Feasibility Dimension"),
    longText("requirement", "Mandatory Requirement / Constraint"),
    text("target", "Target Value / Limit"),
    {
      key: "upstream",
      label: "Upstream Ref",
      type: "select",
      multiple: true,
      options: [],
      optionsFrom: [
        {
          tool: RESEARCH_AIMS,
          field: "objectives",
          column: "id",
          describedBy: "statement",
        },
        {
          tool: EVIDENCE_AND_PRIOR_ART,
          field: "evidence",
          column: "id",
          describedBy: "findings",
        },
        {
          tool: CRITERIA_AND_WEIGHTS,
          field: "boundaries",
          column: "id",
          describedBy: "dimension",
        },
        {
          tool: CRITERIA_AND_WEIGHTS,
          field: "criteria",
          column: "id",
          describedBy: "name",
        },
      ],
    },
    text("method", "Verification Method"),
    list(
      "status",
      "Prelim Status",
      [MET, CONDITIONAL, NOT_MET, UNVERIFIED],
      UNVERIFIED,
      { [MET]: "good", [NOT_MET]: "bad" }
    ),
    list("blocker", "Hard Blocker?", [YES, NO], undefined, { [YES]: "bad" }),
  ],
})

function wrongAmount(row: JsonObject) {
  const capex = amountIn.parse(row.capex)

  return capex !== undefined && capex <= 0
    ? { column: "capex", message: MORE_THAN_0 }
    : undefined
}

export const approaches = register({
  key: "approaches",
  label: "Candidate approaches",
  least: 3,
  plural: "approaches",
  settledWhen: {},
  // A second Primary is no gap in its own row: CHK-01 asks for the one Primary.
  wrongIn: wrongAmount,
  earlierScreens: [TECH_REGISTRY],
  count: { key: "approachesComplete", label: "Approaches complete" },
  columns: [
    keptId("Sol ID", "SOL-", "lastApproach"),
    {
      key: "concept",
      label: "Candidate Concept",
      type: "text",
      required: true,
      unique: true,
    },
    longText("architecture", "Core Architecture & Energy Source"),
    {
      key: "option",
      label: "P4 Option",
      type: "select",
      options: [],
      storesId: true,
      optionsFrom: [
        {
          tool: TECH_REGISTRY,
          field: "alternatives",
          column: "id",
          describedBy: "shortName",
        },
      ],
    },
    {
      key: "capex",
      label: "CAPEX Est (GHS)",
      type: "currency",
      required: true,
    },
    longText("strength", "Primary Strength"),
    longText("risk", "Key Feasibility Risk"),
    list("selected", "Selected?", [PRIMARY, "Fallback", BASELINE, "Excluded"]),
  ],
})

// The second row, and any after it, with a choice that only one row may have.
const chosenTwice = (rows: readonly JsonObject[]): FieldError[] =>
  [PRIMARY, BASELINE].flatMap((choice) =>
    rows
      .flatMap(({ selected }, row) => (selected === choice ? [row] : []))
      .slice(1)
      .map((row) => ({
        field: approaches.field.key,
        row,
        column: "selected",
        message: `Only one approach can be ${choice}.`,
      }))
  )

export function approachProblems(payload: JsonObject): FieldError[] {
  const field = approaches.field.key
  const rows = tableOf(payload, field)

  return [
    ...rows.flatMap((each, row) => {
      const wrong = wrongAmount(each)

      return wrong ? [{ field, row, ...wrong }] : []
    }),
    ...chosenTwice(rows),
  ]
}
