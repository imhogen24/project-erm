import type { TableField } from "@imhogen/engine/tools/define-tool"

import { NOT_RUN } from "@/lib/failed-tests"
import { PRE_TRIAL, PROOF_AND_BOUNDARY, RIG_AND_BOM } from "@/lib/tool-id"

import {
  keptId,
  list,
  longText,
  NO,
  OPEN,
  rolePick,
  text,
  YES,
} from "../settled-tables"
import { inspections, PASS } from "./pre-trial-tables"
import { criteria } from "./proof-tables"
import { architecture } from "./rig-tables"

// The tables and grids of P7.4 as data. The screen (trial-log.ts), its sums and rules
// (trial-values.ts) and the checks (gate.ts) read the same ones.

export const TRIAL_LOCK = "trialLock"

export const NOT_YET = "Not yet"

export const RUN = "Run"

export const FAIL = "Fail"

export const PENDING = "Pending"

export const CLOSED = "Closed"

export const MINOR = "Minor"

export const MAJOR = "Major"

export const CRITICAL = "Critical"

export const VALUE = "value"

export const LEAST_TRIALS = 5

const locked = { lockedWhile: TRIAL_LOCK }

const typedCell = (label: string) => ({
  key: VALUE,
  label,
  type: "number" as const,
  min: -1_000_000_000,
  max: 1_000_000_000,
  decimals: 6,
})

export const rigInputs: TableField = {
  key: "rigInputs",
  label: "Rig inputs",
  type: "table",
  required: true,
  startsWithRow: 1,
  leastRows: 1,
  confirmRemove: true,
  rowName: { column: "id", fallback: "Input" },
  columns: [
    keptId("Input ID", "INP-", "lastInput"),
    text("name", "Input"),
    text("unit", "Unit"),
  ],
}

export const trialsTable: TableField = {
  key: "trials",
  label: "Controlled trial execution log",
  type: "table",
  required: true,
  startsWithRow: LEAST_TRIALS,
  // The least number of rows is the limit min_trial_runs (lib/limited-rows.ts).
  confirmRemove: true,
  rowName: { column: "id", fallback: "Trial" },
  columns: [
    keptId("Trial ID", "TRL-", "lastTrial"),
    text("scenario", "Operating Scenario / Condition"),
    {
      key: "criteria",
      label: "Checked Against",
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
      showUnpicked: "Criteria checked by no trial",
      required: true,
    },
    {
      key: "ran",
      label: "Ran?",
      type: "select",
      options: [NOT_YET, RUN, NOT_RUN],
      startsAs: NOT_YET,
      required: true,
      ...locked,
    },
    {
      key: "trialDate",
      label: "Trial Date",
      type: "date",
      notFuture: true,
      usedWhen: { column: "ran", is: [RUN], mayStayEmpty: true },
      ...locked,
    },
    {
      key: "result",
      label: "Criteria Met?",
      type: "select",
      options: [PASS, FAIL, NOT_RUN, PENDING],
      systemFilled: true,
      wraps: true,
      tones: { [PASS]: "good", [FAIL]: "bad", [NOT_RUN]: "bad" },
      warnsOn: [FAIL, NOT_RUN],
    },
  ],
}

export const inputsSet = {
  key: "inputsSet",
  label: "Inputs set",
  type: "itemGrid" as const,
  itemsFrom: {
    field: rigInputs.key,
    column: "id",
    describedBy: "name",
  },
  itemName: "rig input",
  rowName: { one: "trial", many: "trials" },
  rows: {
    from: {
      field: trialsTable.key,
      column: "id",
      shows: [{ key: "id", label: "Trial ID" }],
    },
  },
  ...locked,
  cells: [typedCell("Input")],
}

export const readingsGrid = {
  key: "readings",
  label: "Readings",
  type: "itemGrid" as const,
  itemsFrom: {
    tool: PROOF_AND_BOUNDARY,
    field: criteria.field.key,
    column: "id",
    describedBy: "criterion",
  },
  itemName: "criterion",
  rowName: { one: "trial", many: "trials" },
  rows: {
    from: {
      field: trialsTable.key,
      column: "id",
      shows: [{ key: "id", label: "Trial ID" }],
    },
  },
  ...locked,
  cells: [typedCell("Reading")],
  foot: [
    { key: "average", label: "Average" },
    { key: "lowest", label: "Lowest" },
    { key: "highest", label: "Highest" },
  ],
}

export const issuesTable: TableField = {
  key: "issues",
  label: "Technical issues & benchtop modification log",
  type: "table",
  required: false,
  confirmRemove: true,
  rowName: { column: "id", fallback: "Issue" },
  columns: [
    keptId("Issue ID", "ISS-P", "lastIssue"),
    {
      key: "links",
      label: "Trial / Subsystem",
      type: "select",
      multiple: true,
      options: [],
      optionsFrom: [
        {
          field: trialsTable.key,
          column: "id",
          describedBy: "scenario",
        },
        {
          tool: RIG_AND_BOM,
          field: architecture.field.key,
          column: "id",
          describedBy: "name",
        },
        {
          tool: PRE_TRIAL,
          field: inspections.field.key,
          column: "id",
          describedBy: "domain",
        },
      ],
      required: true,
    },
    longText("observed", "Observed Issue / Deviation"),
    {
      key: "modification",
      label: "Corrective Modification",
      type: "longText",
    },
    list("retested", "Re-Tested?", [YES, NO], NO, { [YES]: "good" }),
    rolePick("owner", "Owner"),
    list("impact", "Impact", [MINOR, MAJOR, CRITICAL]),
    list("status", "Status", [CLOSED, OPEN], OPEN, { [CLOSED]: "good" }),
  ],
}
