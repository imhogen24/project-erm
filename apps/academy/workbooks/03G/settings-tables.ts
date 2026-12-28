import type { Column, TableField } from "@imhogen/engine/tools/define-tool"

import { CONTROL_LIMITS, HAZOP_MATRIX, INSTRUMENT_PID } from "@/lib/tool-id"

import { HAZARDS } from "../03E/hazop-tables"
import { INSTRUMENTS } from "../03E/instrument-tables"
import { VARIABLES } from "../03E/tables"
import {
  keptId,
  list,
  NO,
  register,
  text,
  workedOut,
  YES,
} from "../settled-tables"
import { sopPick } from "./scope-tables"

// The tables of P7.2 Params PPE & LOTO as data, which the screen, its rules and the
// checks read (lib/work-settings.ts).

export const LEAST_PARAMETERS = 8

export const LEAST_SAFETY = 6

export const FROM_P5 = "P5"

export const OWN_LIMITS = "Own limits"

const inP5 = { column: "from", is: [FROM_P5] }

const inOwn = { column: "from", is: [OWN_LIMITS] }

const ownText = (key: string, label: string): Column => ({
  key,
  label,
  type: "text",
  usedWhen: inOwn,
})

const ownNumber = (
  key: string,
  label: string,
  rest: { mayStayEmpty?: true } = {}
): Column => ({
  key,
  label,
  type: "number",
  usedWhen: { ...inOwn, ...rest },
})

export const parameters = register({
  key: "parameters",
  label: "Controlled operating parameters & tooling register",
  least: LEAST_PARAMETERS,
  plural: "parameters",
  settledWhen: {},
  // Their picks are judged by the copies below (lib/work-settings.ts).
  earlierScreens: [CONTROL_LIMITS, INSTRUMENT_PID],
  count: { key: "parametersComplete", label: "Parameters complete" },
  columns: [
    keptId("Param ID", "PRM-", "lastParameter"),
    sopPick("SOP Ref"),
    {
      key: "from",
      label: "Limits From",
      type: "select",
      options: [FROM_P5, OWN_LIMITS],
      startsAs: OWN_LIMITS,
      required: true,
    },
    {
      key: "variable",
      label: "P5 Limit",
      type: "select",
      options: [],
      optionsFrom: [
        {
          tool: CONTROL_LIMITS,
          field: VARIABLES,
          column: "id",
          describedBy: "variable",
        },
      ],
      storesId: true,
      usedWhen: inP5,
    },
    ownText("name", "Process Parameter"),
    ownText("unit", "Unit"),
    ownNumber("target", "Target"),
    ownNumber("lowest", "Lowest Allowed", { mayStayEmpty: true }),
    ownNumber("highest", "Highest Allowed", { mayStayEmpty: true }),
    {
      key: "instruments",
      label: "Instrument",
      type: "select",
      multiple: true,
      options: [],
      optionsFrom: [
        {
          tool: INSTRUMENT_PID,
          field: INSTRUMENTS,
          column: "tag",
          describedBy: "description",
        },
      ],
      usedWhen: inP5,
    },
    ownText("gauge", "Gauge"),
    text("frequency", "Check Frequency"),
    workedOut("setpoint", "Target Setpoint"),
    workedOut("range", "Allowed Range"),
  ],
})

export const safety = register({
  key: "safety",
  label: "Pre-start, PPE & LOTO safety matrix",
  least: LEAST_SAFETY,
  plural: "safety checks",
  settledWhen: { verified: YES },
  earlierScreens: [HAZOP_MATRIX],
  count: { key: "safetyVerified", label: "Safety checks verified" },
  columns: [
    keptId("Safety ID", "SAF-", "lastSafety"),
    sopPick("SOP Ref"),
    text("hazard", "Hazard Category"),
    text("ppe", "Mandatory PPE"),
    text("isolation", "LOTO Isolation Point"),
    text("preStart", "Pre-Start / Guard Check"),
    // Needed on a new line only, which lib/work-settings.ts says.
    {
      key: "hazards",
      label: "HAZOP Ref",
      type: "select",
      multiple: true,
      options: [],
      optionsFrom: [
        {
          tool: HAZOP_MATRIX,
          field: HAZARDS,
          column: "id",
          describedBy: "deviation",
        },
      ],
    },
    list("verified", "Verified?", [YES, NO], NO, { [YES]: "good" }),
  ],
})

const copyOf = (
  tool: string,
  field: string,
  label: string,
  columns: TableField["columns"]
): TableField => ({
  key: field,
  label,
  type: "table",
  required: false,
  inherited: { tool, field },
  systemFilled: true,
  hidden: true,
  columns,
})

// What the phase is judged by of P5, as it is there until the phase is submitted, and
// from then on as it was. A project with no P5 has none of them.
export const copies: TableField[] = [
  copyOf(CONTROL_LIMITS, VARIABLES, "Limits of P5", [
    { key: "id", label: "Ctl ID", type: "text" },
    { key: "variable", label: "Controlled Variable", type: "text" },
  ]),
  copyOf(INSTRUMENT_PID, INSTRUMENTS, "Instruments of P5", [
    { key: "tag", label: "ISA Tag", type: "text" },
    { key: "description", label: "Description", type: "text" },
  ]),
  copyOf(HAZOP_MATRIX, HAZARDS, "Hazards of P5", [
    { key: "id", label: "HAZ ID", type: "text" },
    { key: "deviation", label: "Guideword / Deviation", type: "text" },
  ]),
]
