import type { JsonObject } from "@imhogen/engine/db/schema"
import type { FieldError } from "@imhogen/engine/records/validate"
import { z } from "zod"

import { tableOf } from "@/lib/gate"
import { SUBSYSTEMS_AND_TRL } from "@/lib/tool-id"

import {
  keptId,
  list,
  longText,
  register,
  workedOut,
} from "../settled-tables"
import { subsystems } from "./subsystem-tables"

// The risk register of P5.4 as data, its score helpers and what is wrong in a row.
// What P5.4 works out across the whole phase is in verdict-points.ts.

export const SUBSYSTEM = "Subsystem"

export const SUPPLY_CHAIN = "Supply Chain"

export const WHOLE_SYSTEM = "Whole System"

export const MITIGATED = "Mitigated"

export const ACTION_IN_P6_P7 = "Action in P6-P7"

export const OPEN_CRITICAL = "Open Critical"

export const CRITICAL_SCORE = 12

const numberIn = z.number().optional().catch(undefined)

const rating = z.number().int().min(1).max(5).optional().catch(undefined)

const RATING_COLUMNS = ["initS", "initL", "postS", "postL"] as const

export type RatingColumn = (typeof RATING_COLUMNS)[number]

// A severity or likelihood rating (1 to 5), or undefined for anything else.
export const ratingIn = (row: JsonObject, column: RatingColumn) =>
  rating.parse(row[column])

// S x L, undefined while either rating is missing or outside 1 to 5.
export function scoreOf(
  row: JsonObject,
  severity: "initS" | "postS",
  likelihood: "initL" | "postL"
): number | undefined {
  const s = ratingIn(row, severity)
  const l = ratingIn(row, likelihood)

  return s === undefined || l === undefined ? undefined : s * l
}

// A row marked Open Critical, or with a residual score of 12 or more, counted once.
export function isCriticalRisk(row: JsonObject): boolean {
  const residual = scoreOf(row, "postS", "postL")

  return (
    row.status === OPEN_CRITICAL ||
    (residual !== undefined && residual >= CRITICAL_SCORE)
  )
}

// An empty cell is the required cell's to report, so a new screen opens with no red.
function wrongRatings(row: JsonObject) {
  return RATING_COLUMNS.flatMap((column) =>
    numberIn.parse(row[column]) !== undefined &&
    ratingIn(row, column) === undefined
      ? [{ column, message: "Enter a whole number from 1 to 5." }]
      : []
  )
}

export const risks = register({
  key: "risks",
  label: "Technical & implementation risk register",
  least: 6,
  plural: "risks",
  settledWhen: {},
  wrongIn: (row) => wrongRatings(row)[0],
  count: { key: "risksComplete", label: "Risks complete" },
  columns: [
    keptId("Risk ID", "RSK-", "lastRisk"),
    list("area", "Risk Area", [SUBSYSTEM, SUPPLY_CHAIN, WHOLE_SYSTEM]),
    {
      key: "subsystem",
      label: "Subsystem",
      type: "select",
      options: [],
      storesId: true,
      optionsFrom: [
        {
          tool: SUBSYSTEMS_AND_TRL,
          field: subsystems.field.key,
          column: "id",
          describedBy: "name",
        },
      ],
      usedWhen: { column: "area", is: [SUBSYSTEM] },
    },
    longText("failureMode", "Failure Mode / Uncertainty"),
    { key: "initS", label: "Init S", type: "number", required: true },
    { key: "initL", label: "Init L", type: "number", required: true },
    { ...workedOut("initScore", "Init Score"), isShort: true },
    longText("mitigation", "Mitigation / P6-P7 Action"),
    { key: "postS", label: "Post S", type: "number", required: true },
    { key: "postL", label: "Post L", type: "number", required: true },
    { ...workedOut("residScore", "Resid Score"), isShort: true },
    {
      key: "status",
      label: "Status",
      type: "select",
      options: [MITIGATED, ACTION_IN_P6_P7, OPEN_CRITICAL],
      required: true,
      tones: { [MITIGATED]: "good", [OPEN_CRITICAL]: "bad" },
      warnsOn: [OPEN_CRITICAL],
    },
  ],
})

export const riskProblems = (payload: JsonObject): FieldError[] =>
  tableOf(payload, risks.field.key).flatMap((each, row) =>
    wrongRatings(each).map((wrong) => ({
      field: risks.field.key,
      row,
      ...wrong,
    }))
  )

// The five points the feasibility result rests on, in the order of RG-5's summary.
export const summaryRows = [
  { section: "Requirements", source: "P5.1", owner: "DE" },
  { section: "Subsystems & TRL", source: "P5.2", owner: "DE" },
  { section: "Cost & Payback", source: "P5.3", owner: "AN" },
  { section: "Local Readiness", source: "P5.3", owner: "AN" },
  { section: "Risks", source: "P5.4", owner: "AN" },
]
