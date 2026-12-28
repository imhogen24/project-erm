import type { JsonObject } from "@imhogen/engine/db/schema"

import { textIn } from "@/lib/proto-kit"

import { instrumentPick } from "../instrument-picks"
import {
  keptId,
  list,
  longText,
  register,
  resultOf,
  rolePick,
  text,
} from "../settled-tables"

// The table of P7.3 as data, and what is wrong in a row of it. What it adds up to is in
// pre-trial-values.ts, and whether the rig may be switched on in trial-clearance.ts.

export const CLEARED = "Cleared"

export const HOLD = "Hold"

export const PASS = "Pass"

const FAIL = "Fail"

const PENDING = "Pending"

const SENSOR_CALIBRATION = "Sensor Calibration"

// Each needs an inspection before anybody switches the rig on.
export const NAMED_DOMAINS = [
  "Structure & Sealing",
  "High-Temperature Insulation & Guarding",
  "Gas & Flue-Gas Leaks",
  SENSOR_CALIBRATION,
  "Electrical Isolation & E-Stop",
  "Fire Suppression & PPE",
] as const

export const PICK_INSTRUMENTS = "Pick the instruments that were checked."

export const wrongInInspection = (row: JsonObject) =>
  row.domain === SENSOR_CALIBRATION && textIn(row, instrumentPick.key) === ""
    ? { column: instrumentPick.key, message: PICK_INSTRUMENTS }
    : undefined

export const inspections = register({
  key: "inspections",
  label: "Pre-trial inspection checklist",
  least: 6,
  plural: "inspections",
  settledWhen: { result: PASS },
  wrongIn: wrongInInspection,
  count: { key: "inspectionsCleared", label: "Inspections cleared" },
  columns: [
    keptId("Insp ID", "INSP-", "lastInspection"),
    list("domain", "Inspection Domain", [...NAMED_DOMAINS, "Other"]),
    longText("requirement", "Acceptance Requirement / Safety Criterion"),
    text("evidence", "Evidence / Method"),
    instrumentPick,
    rolePick("inspector", "Inspector"),
    {
      key: "inspectedOn",
      label: "Insp Date",
      type: "date",
      notFuture: true,
      required: true,
    },
    list("result", "Result", [PASS, FAIL, PENDING], PENDING, {
      [PASS]: "good",
      [FAIL]: "bad",
    }),
    resultOf("gateAction", "Gate Action", { [CLEARED]: "good", [HOLD]: "bad" }),
  ],
})
