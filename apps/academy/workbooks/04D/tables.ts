import type { JsonObject } from "@imhogen/engine/db/schema"
import type { FieldError } from "@imhogen/engine/records/validate"
import { z } from "zod"

import { tableOf } from "@/lib/gate"

import {
  keptId,
  list,
  longText,
  NO,
  register,
  rolePick,
  text,
  YES,
} from "../settled-tables"

// The tables of P4.1 and P4.2 as data, and what is wrong in one of their rows. What
// they add up to is in benchmark.ts.

const LOCKED = "Locked"

const DRAFT = "Draft"

export const MEASURED = "Indep. Measured"

export const FROM_LITERATURE = "Peer-Reviewed Lit"

export const HIGH = "High"

export const HIGHER = "Higher Better"

export const LOWER = "Lower Better"

const numberIn = z.number().optional().catch(undefined)

type Wrong = { column: string; message: string }

const isWholeWithin = (value: number, from: number, to: number) =>
  Number.isInteger(value) && value >= from && value <= to

// An empty cell is the required cell's to report.
function wrongInCriterion(row: JsonObject): Wrong[] {
  const weight = numberIn.parse(row.weight)

  return weight !== undefined && weight <= 0
    ? [{ column: "weight", message: "The weight must be more than 0." }]
    : []
}

function wrongInOption(row: JsonObject): Wrong[] {
  const trl = numberIn.parse(row.trl)
  const year = numberIn.parse(row.dataYear)

  return [
    ...(trl !== undefined && !isWholeWithin(trl, 1, 9)
      ? [{ column: "trl", message: "Enter a whole number from 1 to 9." }]
      : []),
    ...(year !== undefined && !isWholeWithin(year, 1900, 2100)
      ? [{ column: "dataYear", message: "Enter a year, such as 2025." }]
      : []),
  ]
}

const wrongRows = (
  payload: JsonObject,
  field: string,
  wrongIn: (row: JsonObject) => Wrong[]
): FieldError[] =>
  tableOf(payload, field).flatMap((row, index) =>
    wrongIn(row).map((wrong) => ({ field, row: index, ...wrong }))
  )

export const boundaries = register({
  key: "boundaries",
  label: "Decision context & comparison boundaries",
  least: 4,
  plural: "boundaries",
  settledWhen: { normalized: YES, status: LOCKED },
  count: { key: "boundariesLocked", label: "Boundaries locked" },
  columns: [
    keptId("Bnd ID", "BND-", "lastBoundary"),
    text("dimension", "Boundary Dimension"),
    longText("basis", "Locked Comparison Basis / Rule"),
    text("source", "Ref / Source"),
    rolePick("owner", "Owner"),
    list("normalized", "Normalized?", [YES, NO], NO, { [YES]: "good" }),
    text("guardrail", "Exclusion / Guardrail"),
    list("status", "Status", [LOCKED, DRAFT], DRAFT, { [LOCKED]: "good" }),
  ],
})

export const criteria = register({
  key: "criteria",
  label: "Measurable benchmarking criteria & MCDA weights",
  least: 6,
  limit: "min_benchmark_criteria",
  plural: "criteria",
  settledWhen: { approved: YES },
  wrongIn: (row) => wrongInCriterion(row)[0],
  count: { key: "criteriaApproved", label: "Criteria approved" },
  columns: [
    keptId("Crit ID", "CRT-", "lastCriterion"),
    text("dimension", "Dimension"),
    {
      key: "name",
      label: "Criterion Name",
      type: "text",
      required: true,
      unique: true,
    },
    text("unit", "Unit / Scale"),
    list("direction", "Direction", [HIGHER, LOWER]),
    {
      key: "weight",
      label: "MCDA Weight",
      type: "percentage",
      required: true,
    },
    text("scoringRule", "Scoring Rule (1–5)"),
    list("approved", "Approved?", [YES, NO], NO, { [YES]: "good" }),
  ],
})

export const alternatives = register({
  key: "alternatives",
  label: "Benchmark alternatives & credibility register",
  least: 4,
  limit: "min_benchmark_options",
  plural: "options",
  settledWhen: { included: YES },
  wrongIn: (row) => wrongInOption(row)[0],
  count: { key: "optionsIncluded", label: "Options included" },
  columns: [
    keptId("Alt ID", "ALT-", "lastAlternative"),
    text("technology", "Technology / System Alternative"),
    // Not in the sheet's register, though its other tables name each option by one.
    {
      key: "shortName",
      label: "Short Name",
      type: "text",
      required: true,
      unique: true,
    },
    text("origin", "Vendor / Origin"),
    { key: "trl", label: "TRL", type: "number", required: true },
    list("evidence", "Evidence Source Type", [
      MEASURED,
      FROM_LITERATURE,
      "Vendor Spec",
      "Eng. Estimate",
    ]),
    list("credibility", "Credibility", [HIGH, "Medium", "Low"]),
    { key: "dataYear", label: "Data Year", type: "number", required: true },
    list("included", "Included?", [YES, NO], YES),
  ],
})

export const wrongCriteria = (payload: JsonObject) =>
  wrongRows(payload, criteria.field.key, wrongInCriterion)

export const wrongOptions = (payload: JsonObject) =>
  wrongRows(payload, alternatives.field.key, wrongInOption)
