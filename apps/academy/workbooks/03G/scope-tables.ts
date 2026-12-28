import type { Column } from "@imhogen/engine/tools/define-tool"

import { numberOf } from "@/lib/cell-values"
import { EQUIPMENT } from "@/lib/equipment"
import {
  CAPACITY_BASIS,
  EQUIPMENT_SCHEDULE,
  SCOPE_AND_TWI,
} from "@/lib/tool-id"

import {
  keptId,
  list,
  longText,
  NO,
  register,
  resultOf,
  text,
  YES,
} from "../settled-tables"

// The tables of P7.1 Scope & TWI Breakdown as data, which the screen, its rules and the
// checks read (lib/work-instructions.ts).

export const LEAST_SOPS = 5

export const LEAST_STEPS = 8

export const NOTHING = "-"

export const SOPS = "sops"

// "-" is in a row nobody has written in, so a new screen opens with no red.
export const sops = register({
  key: SOPS,
  label: "SOP scope, target operators & boundary register",
  least: LEAST_SOPS,
  plural: "SOPs",
  settledWhen: {},
  // A project has one of the two, by its route.
  earlierScreens: [EQUIPMENT_SCHEDULE, CAPACITY_BASIS],
  count: { key: "sopsDefined", label: "SOPs defined" },
  columns: [
    keptId("SOP ID", "SOP-", "lastSop"),
    text("name", "Process Node / Area"),
    {
      key: "machines",
      label: "Equipment (empty: whole line)",
      type: "select",
      multiple: true,
      options: [],
      optionsFrom: [
        {
          tool: EQUIPMENT_SCHEDULE,
          field: EQUIPMENT,
          column: "id",
          describedBy: "name",
        },
        {
          tool: CAPACITY_BASIS,
          field: "stations",
          column: "id",
          describedBy: "name",
        },
      ],
    },
    text("role", "Intended Operator Role"),
    longText("boundary", "Trigger & Operating Boundary"),
    text("skill", "Required Skill / Cert"),
    text("rev", "Rev"),
    resultOf("defined", "SOP Defined?", {
      [YES]: "good",
      [NO]: "bad",
      [NOTHING]: null,
    }),
  ],
})

// One SOP of P7.1, by its ID. That screen itself reads its own rows, as typed.
export const sopPick = (
  label: string,
  { isOwn = false }: { isOwn?: boolean } = {}
): Column => ({
  key: "sop",
  label,
  type: "select",
  options: [],
  optionsFrom: [
    {
      ...(!isOwn && { tool: SCOPE_AND_TWI }),
      field: SOPS,
      column: "id",
      describedBy: "name",
    },
  ],
  storesId: true,
  required: true,
})

const stepRows = register({
  key: "steps",
  label: "TWI job breakdown sheet",
  least: LEAST_STEPS,
  limit: "min_twi_steps",
  plural: "steps",
  settledWhen: { visual: YES },
  wrongIn: ({ minutes }) =>
    (numberOf(minutes) ?? 1) <= 0
      ? { column: "minutes", message: "Must be more than 0" }
      : undefined,
  count: {
    key: "stepsWithVisual",
    label: "Steps with a visual reference",
  },
  columns: [
    keptId("Step ID", "TWI-", "lastStep"),
    sopPick("SOP Ref", { isOwn: true }),
    text("step", "Major Step"),
    text("equipment", "Equipment / Tool"),
    longText("keyPoint", "Key Point (How / Critical Limit)"),
    longText("reason", "Reason Why (Quality / Safety Impact)"),
    text("prevented", "Defect / Hazard Prevented"),
    {
      key: "minutes",
      label: "Std Time (min)",
      type: "number",
      positive: true,
      required: true,
    },
    list("visual", "Visual Ref?", [YES, NO], NO, { [YES]: "good" }),
  ],
})

export const steps = {
  ...stepRows,
  field: { ...stepRows.field, movableRows: true as const },
}
