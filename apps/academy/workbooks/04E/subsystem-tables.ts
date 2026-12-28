import type { JsonObject } from "@imhogen/engine/db/schema"
import type { FieldError } from "@imhogen/engine/records/validate"
import { z } from "zod"

import { tableOf } from "@/lib/gate"

import {
  keptId,
  list,
  longText,
  OPEN,
  register,
  rolePick,
  text,
  workedOut,
} from "../settled-tables"

// The two tables of P5.2 as data, and what is wrong in one of their rows. What they add
// up to is in feasibility.ts.

const numberIn = z.number().optional().catch(undefined)

const level = z.number().int().min(1).max(9).optional().catch(undefined)

// A technology readiness level, or undefined for anything that is none.
export const levelIn = (row: JsonObject, column: "current" | "target") =>
  level.parse(row[column])

// An empty cell is the required cell's to report.
function wrongLevels(row: JsonObject) {
  const wrong = (["current", "target"] as const).flatMap((column) =>
    numberIn.parse(row[column]) !== undefined &&
    levelIn(row, column) === undefined
      ? [{ column, message: "Enter a whole number from 1 to 9." }]
      : []
  )

  const current = levelIn(row, "current")
  const target = levelIn(row, "target")

  return current !== undefined && target !== undefined && target < current
    ? [
        {
          column: "target",
          message: "The target cannot be below the current TRL.",
        },
      ]
    : wrong
}

export const subsystems = register({
  key: "subsystems",
  label: "Subsystem decomposition & NASA TRL",
  least: 5,
  limit: "min_subsystems",
  plural: "subsystems",
  settledWhen: {},
  wrongIn: (row) => wrongLevels(row)[0],
  count: { key: "subsystemsWithGap", label: "Subsystems with a gap" },
  columns: [
    keptId("Sub ID", "SUB-", "lastSubsystem"),
    text("name", "Subsystem Name"),
    longText("function", "Critical Technical Function"),
    { key: "current", label: "Current TRL", type: "number", required: true },
    { key: "target", label: "Target TRL", type: "number", required: true },
    { ...workedOut("gap", "TRL Gap"), isShort: true },
    text("supply", "Local Supply / Fab"),
    list("path", "Verification Path", [
      "P6 Exp Test",
      "P7 PoC",
      "COTS Verified",
      "Sim Only",
    ]),
  ],
})

export const gaps = register({
  key: "gaps",
  label: "Technical evidence gaps & resolution plan",
  least: 4,
  plural: "gaps",
  settledWhen: {},
  count: { key: "gapsRouted", label: "Gaps routed or closed" },
  columns: [
    keptId("Gap ID", "GAP-F", "lastGap"),
    {
      key: "linked",
      label: "Linked Subs",
      type: "select",
      multiple: true,
      options: [],
      optionsFrom: [
        { field: subsystems.field.key, column: "id", describedBy: "name" },
      ],
      required: true,
    },
    longText("uncertainty", "Technical Uncertainty / Evidence Gap"),
    longText("impact", "Impact if Unresolved"),
    longText("activity", "Resolution Activity"),
    rolePick("owner", "Owner"),
    list(
      "status",
      "Status",
      ["Routed to P6", "Routed to P7", "Closed", OPEN],
      OPEN
    ),
  ],
})

export const subsystemProblems = (payload: JsonObject): FieldError[] =>
  tableOf(payload, subsystems.field.key).flatMap((each, row) =>
    wrongLevels(each).map((wrong) => ({
      field: subsystems.field.key,
      row,
      ...wrong,
    }))
  )
