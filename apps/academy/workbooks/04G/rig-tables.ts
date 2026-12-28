import type { JsonObject } from "@imhogen/engine/db/schema"
import { z } from "zod"

import { ABOVE_ZERO, ZERO_OR_MORE } from "@/lib/calculations"
import { numberOf } from "@/lib/cell-values"
import { PROOF_AND_BOUNDARY } from "@/lib/tool-id"

import {
  keptId,
  list,
  longText,
  NO,
  register,
  text,
  YES,
} from "../settled-tables"
import { criteria } from "./proof-tables"

// The two tables of P7.2 as data, and what is wrong in their rows. What they add up to is
// in rig-values.ts.

type Wrong = { column: string; message: string }

const level = z.number().int().min(1).max(9)

// The highest technology readiness level a rig on a bench can show.
const MOST_ON_A_BENCH = 4

const LEVELS = ["entryTrl", "targetTrl"] as const

// An empty cell is the required cell's to report.
export function wrongInSubsystem(row: JsonObject): Wrong[] {
  const wrong = LEVELS.filter(
    (column) =>
      numberOf(row[column]) !== undefined &&
      !level.safeParse(row[column]).success
  )

  if (wrong.length > 0) {
    return wrong.map((column) => ({
      column,
      message: "Enter a whole number from 1 to 9.",
    }))
  }

  const [entry, target] = LEVELS.map((column) => numberOf(row[column]))

  if (target === undefined) {
    return []
  }

  if (entry !== undefined && target < entry) {
    return [
      {
        column: "targetTrl",
        message: "The target cannot be below the entry TRL.",
      },
    ]
  }

  return target > MOST_ON_A_BENCH
    ? [
        {
          column: "targetTrl",
          message: `A bench-top rig shows at most TRL ${MOST_ON_A_BENCH}.`,
        },
      ]
    : []
}

export const architecture = register({
  key: "architecture",
  label: "Minimum functional architecture",
  least: 5,
  plural: "subsystems",
  settledWhen: { ready: YES },
  wrongIn: (row) => wrongInSubsystem(row)[0],
  count: { key: "subsystemsReady", label: "Subsystems ready" },
  columns: [
    keptId("Arch ID", "ARC-", "lastSubsystem"),
    text("name", "Subsystem / Functional Module"),
    longText("function", "Core Function Demonstrated"),
    {
      key: "criteria",
      label: "Linked Crit",
      type: "select",
      multiple: true,
      options: [],
      optionsFrom: [
        {
          tool: PROOF_AND_BOUNDARY,
          field: criteria.field.key,
          column: "id",
          describedBy: "criterion",
        },
      ],
      required: true,
    },
    { key: "entryTrl", label: "Entry TRL", type: "number", required: true },
    { key: "targetTrl", label: "Target TRL", type: "number", required: true },
    text("approach", "Build Approach"),
    list("ready", "Arch Ready?", [YES, NO], NO, { [YES]: "good" }),
  ],
})

export const wrongInPart = (row: JsonObject): Wrong[] => [
  ...((numberOf(row.quantity) ?? 1) <= 0
    ? [{ column: "quantity", message: ABOVE_ZERO }]
    : []),
  // 0 for something borrowed.
  ...((numberOf(row.unitCost) ?? 0) < 0
    ? [{ column: "unitCost", message: ZERO_OR_MORE }]
    : []),
]

export const parts = register({
  key: "parts",
  label: "Proof-of-concept bill of materials",
  least: 8,
  plural: "items",
  settledWhen: { procured: YES },
  wrongIn: (row) => wrongInPart(row)[0],
  count: { key: "itemsProcured", label: "Items procured" },
  columns: [
    keptId("Item ID", "POC-", "lastPart"),
    text("description", "Component / Material Description"),
    {
      key: "subsystem",
      label: "Subsystem",
      type: "select",
      multiple: true,
      options: [],
      optionsFrom: [
        { field: architecture.field.key, column: "id", describedBy: "name" },
      ],
      required: true,
    },
    list("source", "Source Type", ["Lab / COTS", "Workshop Fab", "COTS Buy"]),
    { key: "quantity", label: "Qty", type: "number", required: true },
    {
      key: "unitCost",
      label: "Unit Cost (GHS)",
      type: "currency",
      required: true,
    },
    // Written by the app with its commas.
    {
      key: "totalCost",
      label: "Total Cost (GHS)",
      type: "number",
      systemFilled: true,
    },
    list("procured", "Procured?", [YES, NO], NO, { [YES]: "good" }),
  ],
})
