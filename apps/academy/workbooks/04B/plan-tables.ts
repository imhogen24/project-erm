import type { JsonObject } from "@imhogen/engine/db/schema"

import { tableOf, type GateWork } from "@/lib/gate"
import { INSTRUMENT_LOG, PROBLEM_FILTER, RESEARCH_AIMS } from "@/lib/tool-id"

import {
  keptId,
  list,
  longText,
  NO,
  register,
  resultOf,
  rolePick,
  rowStates,
  text,
  totalsOf,
  YES,
} from "../settled-tables"

// The two tables of P2.1 as data, and what the app fills in on their rows.

const TRACED = "Traced"

const CLEARED = "Cleared"

export const objectives = register({
  key: "objectives",
  label: "Investigation objectives & information requirements",
  least: 5,
  plural: "objectives",
  settledWhen: { locked: YES },
  earlierScreens: [RESEARCH_AIMS, PROBLEM_FILTER],
  count: { key: "tracedObjectives", label: "Objectives traced" },
  columns: [
    keptId("Inv ID", "INV-", "lastObjective"),
    longText("objective", "Investigation Objective / Question"),
    {
      key: "answers",
      label: "Research Question / Gap",
      type: "select",
      multiple: true,
      options: [],
      optionsFrom: [
        {
          tool: RESEARCH_AIMS,
          field: "questions",
          column: "id",
          describedBy: "question",
        },
        {
          tool: PROBLEM_FILTER,
          field: "gaps",
          column: "id",
          describedBy: "description",
        },
      ],
      required: true,
    },
    text("parameter", "Target Parameter & Unit"),
    text("frequency", "Sample Freq"),
    {
      key: "instruments",
      label: "Assigned Instrument",
      type: "select",
      multiple: true,
      options: [],
      optionsFrom: [
        {
          tool: INSTRUMENT_LOG,
          field: "instruments",
          column: "id",
          describedBy: "name",
        },
      ],
      required: true,
    },
    list("locked", "Plan Locked?", [YES, NO], NO, { [YES]: "good" }),
    resultOf("trace", "Trace Check", { [TRACED]: "good", Incomplete: null }),
  ],
})

export const protocols = register({
  key: "protocols",
  label: "Field & lab data collection protocol & safety access",
  least: 4,
  plural: "protocols",
  settledWhen: { cleared: YES },
  count: { key: "clearedProtocols", label: "Protocols cleared" },
  columns: [
    keptId("Proto ID", "PRT-", "lastProtocol"),
    longText("protocol", "Sampling / Test Protocol"),
    text("location", "Location"),
    longText("safety", "PPE & Safety Requirement"),
    rolePick("lead", "Lead Role"),
    text("format", "Data Format"),
    list("cleared", "Safety Cleared?", [YES, NO], NO, { [YES]: "good" }),
    resultOf("gate", "Gate Status", { [CLEARED]: "good", Hold: null }),
  ],
})

const planTotals = totalsOf(objectives, protocols)

// What the app fills in on P2.1 as it is typed. `records` holds P2.3 as it is saved.
export function planValues(
  payload: JsonObject,
  { records }: GateWork
): JsonObject {
  const traced = rowStates(objectives, payload, records)
  const cleared = rowStates(protocols, payload, records)

  return {
    objectives: tableOf(payload, "objectives").map((row, index) => ({
      ...row,
      trace: traced[index]!.isSettled ? TRACED : "Incomplete",
    })),
    protocols: tableOf(payload, "protocols").map((row, index) => ({
      ...row,
      gate: cleared[index]!.isSettled ? CLEARED : "Hold",
    })),
    ...planTotals(payload, records),
  }
}
