import type { JsonObject } from "@imhogen/engine/db/schema"
import type { FieldError } from "@imhogen/engine/records/validate"
import type { TableField } from "@imhogen/engine/tools/define-tool"
import { z } from "zod"

import { tableOf } from "@/lib/gate"
import { REQS_AND_CONSTRAINTS } from "@/lib/tool-id"

import {
  keptId,
  list,
  longText,
  NO,
  register,
  resultOf,
  rolePick,
  text,
  YES,
} from "../settled-tables"
import {
  approaches,
  CONDITIONAL,
  MORE_THAN_0,
  UNVERIFIED,
} from "./requirement-tables"

// The tables of P5.3 as data, and what is wrong with its answers. What they add up to is
// in feasibility.ts.

export const CAPACITY = "capacity"

export const VERIFIED = "Verified"

export const PASS = "Pass"

export const FAIL = "Fail"

const numberIn = z.number().optional().catch(undefined)

// A number the app fills in, which it writes with its commas.
const figure = (key: string, label: string) => ({
  key,
  label,
  type: "number" as const,
  systemFilled: true,
})

// One row for each approach of P5.1. What is typed stays with the approach's ID
// (lib/followed-rows.ts).
export const costs: TableField = {
  key: "costs",
  label: "CAPEX/OPEX payback comparison",
  type: "table",
  required: true,
  rowsFrom: {
    tool: REQS_AND_CONSTRAINTS,
    field: approaches.field.key,
    keyedBy: "id",
  },
  columns: [
    {
      key: "id",
      label: "Sol ID",
      type: "text",
      systemFilled: true,
      isShort: true,
    },
    {
      key: "concept",
      label: "Technical Approach",
      type: "text",
      systemFilled: true,
    },
    figure("capex", "CAPEX (GHS)"),
    figure("delta", "Ceiling Delta (GHS)"),
    {
      key: "fuel",
      label: "Fuel OPEX (GHS/t)",
      type: "currency",
      required: true,
    },
    figure("annual", "Annual OPEX (GHS)"),
    figure("savings", "Annual Savings vs Baseline (GHS)"),
    // It can say Never.
    {
      key: "payback",
      label: "Simple Payback (yrs)",
      type: "text",
      systemFilled: true,
      isShort: true,
    },
    resultOf("withinCap", "CAPEX Within Cap?", {
      [YES]: "good",
      [NO]: "bad",
      "-": null,
    }),
  ],
}

export const readiness = register({
  key: "readiness",
  label: "Operational, supply-chain & hygiene readiness audit",
  least: 5,
  plural: "readiness rows",
  settledWhen: {},
  count: { key: "readinessPassed", label: "Readiness passed" },
  columns: [
    keptId("Audit ID", "OPS-", "lastAudit"),
    text("dimension", "Readiness Dimension"),
    longText("assessment", "Site / Local Capability Assessment"),
    text("target", "Target Metric"),
    list(
      "status",
      "Verified Status",
      [VERIFIED, CONDITIONAL, UNVERIFIED],
      UNVERIFIED,
      { [VERIFIED]: "good" }
    ),
    rolePick("owner", "Owner"),
    list("risk", "Risk Level", ["Low", "Medium", "High"]),
    resultOf("gate", "Gate", { [PASS]: "good", [FAIL]: "bad", "-": null }),
  ],
})

export function tradeProblems(payload: JsonObject): FieldError[] {
  const capacity = numberIn.parse(payload[CAPACITY])

  return [
    ...(capacity !== undefined && capacity <= 0
      ? [{ field: CAPACITY, message: MORE_THAN_0 }]
      : []),
    ...tableOf(payload, costs.key).flatMap((each, row) =>
      (numberIn.parse(each.fuel) ?? 0) < 0
        ? [
            {
              field: costs.key,
              row,
              column: "fuel",
              message: "This cannot be below 0.",
            },
          ]
        : []
    ),
  ]
}
