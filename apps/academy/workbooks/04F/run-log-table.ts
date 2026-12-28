import type { Column, TableField } from "@imhogen/engine/tools/define-tool"

import { DOE_PLAN } from "@/lib/tool-id"

import { workedOut } from "../settled-tables"
import { derived, factors, LEVEL, measures, runs } from "./doe-tables"
import { instrumentPick } from "../instrument-picks"

// The log of P6.3 and its three grids as data. They follow the plan of P6.1: a row for each
// of its runs, and a column of a grid for each of its factors, measures or worked-out
// responses. All that is typed is locked while testing is on hold. No cell is marked as
// required, as an excluded run may have none: raw-data-values.ts asks for them.

export const VALID = "Valid"

export const FLAGGED = "Flagged"

export const EXCLUDED = "Excluded"

// The hidden field that says why nothing can be typed.
export const TESTING_LOCK = "testingLock"

const locked = { lockedWhile: TESTING_LOCK }

const typedColumns: Column[] = [
  { key: "date", label: "Test Date", type: "date", notFuture: true },
  { key: "time", label: "Start Time", type: "time" },
  { key: "ambient", label: "Ambient (°C)", type: "number" },
  instrumentPick,
  { key: "replicates", label: "Replicates Done", type: "number" },
  {
    key: "status",
    label: "Data Status",
    type: "select",
    options: [VALID, FLAGGED, EXCLUDED],
    tones: { [VALID]: "good", [FLAGGED]: "bad" },
  },
  {
    key: "why",
    label: "Why",
    type: "longText",
    usedWhen: { column: "status", is: [FLAGGED, EXCLUDED] },
  },
]

export const log: TableField = {
  key: "log",
  label: "DOE run data log",
  type: "table",
  required: false,
  rowsFrom: { tool: DOE_PLAN, field: runs.field.key, keyedBy: "id" },
  columns: [
    {
      key: "id",
      label: "Run ID",
      type: "text",
      systemFilled: true,
      isShort: true,
    },
    workedOut("type", "Run Type"),
    { ...workedOut("planned", "Planned Replicates"), isShort: true },
    ...typedColumns.map((column) => ({ ...column, ...locked })),
  ],
}

export const REACHED = "reached"

export const MEASURED = "measured"

export const DERIVED = "derived"

const foot = [
  { key: "average", label: "Average" },
  { key: "highest", label: "Highest" },
]

const perRun = (
  key: string,
  label: string,
  itemName: string,
  items: string
) => ({
  key,
  label,
  type: "itemGrid" as const,
  itemsFrom: {
    tool: DOE_PLAN,
    field: items,
    column: "id",
    describedBy: "name",
  },
  itemName,
  rowName: { one: "run", many: "runs" },
  rows: {
    from: {
      tool: DOE_PLAN,
      field: runs.field.key,
      column: "id",
      shows: [{ key: "id", label: "Run ID" }],
    },
  },
  foot,
})

const typedCell = (label: string) => ({
  key: LEVEL,
  label,
  type: "number" as const,
  min: -1_000_000_000,
  max: 1_000_000_000,
  decimals: 6,
})

export const reached = {
  ...perRun(REACHED, "Levels reached", "factor", factors.field.key),
  ...locked,
  cells: [typedCell("Level")],
}

export const measured = {
  ...perRun(MEASURED, "Measurements", "measurement", measures.field.key),
  ...locked,
  cells: [typedCell("Mean")],
}

export const workedOutGrid = {
  ...perRun(
    DERIVED,
    "Worked-out responses",
    "worked-out response",
    derived.field.key
  ),
  cells: [{ key: LEVEL, label: "Value", type: "worked" as const }],
}
