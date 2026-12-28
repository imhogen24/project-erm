import type { JsonObject } from "@imhogen/engine/db/schema"

import { numberOf } from "@/lib/cell-values"
import { routes } from "@/lib/project-routes"
import { AT_LEAST, AT_MOST, BETWEEN } from "@/lib/spec-lists"
import { meetsTarget, MORE_THAN_FIRST, targetIn } from "@/lib/spec-targets"
import { DOE_PLAN, SUBSYSTEMS_AND_TRL } from "@/lib/tool-id"

import {
  keptId,
  list,
  longText,
  NO,
  register,
  text,
  YES,
  type RegisterTable,
} from "../settled-tables"

// The two tables of P7.1 as data, and what is wrong in a row of the second. What they add
// up to is in proof-values.ts.

export const LOCKED = "Locked"

export const DRAFT = "Draft"

export const boundaries = register({
  key: "boundaries",
  label: "Breadboard vs. prototype scope boundary",
  least: 5,
  plural: "boundaries",
  settledWhen: { creep: NO, status: LOCKED },
  count: { key: "boundariesLocked", label: "Boundaries locked" },
  columns: [
    keptId("Bnd ID", "BND-P", "lastBoundary"),
    text("element", "Technical Element / Scope Item"),
    longText("proves", "What PoC Must Prove (In-Scope)"),
    longText("excludes", "Explicitly Excluded (Out-of-Scope)"),
    list("fidelity", "Fidelity Tier", [
      "Breadboard",
      "Benchtop Rig",
      "Lab Feeder",
      "Lab DAQ",
    ]),
    {
      key: "route",
      label: "Route If Needed",
      type: "select",
      multiple: true,
      options: [
        routes["AC-PD"].name,
        routes["AC-PR-A"].name,
        routes["AC-PR-B"].name,
      ],
      required: true,
    },
    {
      key: "creep",
      label: "Scope Creep?",
      type: "select",
      options: [NO, YES],
      warnsOn: [YES],
      required: true,
    },
    list("status", "Status", [LOCKED, DRAFT], DRAFT, { [LOCKED]: "good" }),
  ],
})

export const MISSES_ITS_LIMIT = "The target does not meet its own limit."

// What is wrong between the numbers of a criterion, the first thing to correct.
export function wrongInCriterion(row: JsonObject) {
  const limit = targetIn(row)

  if (
    limit.comparison === BETWEEN &&
    limit.target !== undefined &&
    limit.upTo !== undefined &&
    limit.upTo <= limit.target
  ) {
    return { column: "upTo", message: MORE_THAN_FIRST }
  }

  const aim = numberOf(row.aim)

  return aim !== undefined && meetsTarget(limit, aim) === false
    ? { column: "aim", message: MISSES_ITS_LIMIT }
    : undefined
}

const criteriaTable = register({
  key: "criteria",
  label: "Measurable demonstration criteria",
  least: 5,
  plural: "criteria",
  settledWhen: { locked: YES },
  earlierScreens: [SUBSYSTEMS_AND_TRL, DOE_PLAN],
  wrongIn: wrongInCriterion,
  count: { key: "criteriaLocked", label: "Criteria locked" },
  columns: [
    keptId("Crit ID", "DEM-", "lastCriterion"),
    text("criterion", "Demonstration Criterion"),
    list("kind", "Kind", ["Performance", "Safety"]),
    {
      key: "refs",
      label: "Linked 04E/04F Ref",
      type: "select",
      multiple: true,
      options: [],
      optionsFrom: [
        {
          tool: SUBSYSTEMS_AND_TRL,
          field: "gaps",
          column: "id",
          describedBy: "uncertainty",
        },
        {
          tool: DOE_PLAN,
          field: "hypotheses",
          column: "id",
          describedBy: "statement",
        },
      ],
      required: true,
    },
    longText("protocol", "Test Condition / Protocol"),
    { key: "aim", label: "Target Value", type: "number", required: true },
    // The three that targetIn and meetsTarget read (lib/spec-targets.ts).
    list("comparison", "Must Be", [AT_LEAST, AT_MOST, BETWEEN]),
    { key: "target", label: "Limit", type: "number", required: true },
    {
      key: "upTo",
      label: "Up To",
      type: "number",
      usedWhen: { column: "comparison", is: [BETWEEN] },
    },
    text("unit", "Unit"),
    list("locked", "Locked?", [YES, NO], NO, { [YES]: "good" }),
  ],
})

// Each row is a card, as the hypotheses of P6.1 are.
export const criteria: RegisterTable = {
  ...criteriaTable,
  field: {
    ...criteriaTable.field,
    layout: "cards",
    rowName: { column: "id", fallback: "Criterion" },
  },
}
