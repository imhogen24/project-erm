import type { Column, TableField } from "@imhogen/engine/tools/define-tool"

import { studentRoles } from "@/db/schema/lists"
import { roleTitle } from "@/lib/role-names"
import { MASTER_BOM } from "@/lib/tool-id"
import { partsTable } from "@/workbooks/02E/tables"

import {
  CLEARED,
  CLOSED,
  COMPLETE,
  FAIL,
  fidelityTiers,
  HOLD,
  KITTED,
  kitStatuses,
  LEAST,
  makeBuyOptions,
  NO,
  NOT_STARTED,
  OPEN,
  PASS,
  PENDING,
  severities,
  stepStatuses,
  YES,
} from "./lists"

// The tables of 02F as data. The screens, their sums (lib/proto-kit.ts and
// lib/build-safety.ts) and the checks read the same ones.

const typed = (
  key: string,
  label: string,
  type: "text" | "longText" | "number"
): Column => ({ key, label, type, required: true })

const owner: Column = {
  key: "owner",
  label: "Owner",
  type: "select",
  multiple: true,
  options: [...studentRoles],
  optionNames: Object.fromEntries(
    studentRoles.map((role) => [role, roleTitle(role)])
  ),
  required: true,
}

// The parts of the approved parts list, "BOM-09: 1.5 kW motor".
const fromPartsList = [
  {
    tool: MASTER_BOM,
    field: partsTable.key,
    column: "id",
    describedBy: "name",
  },
]

export const kitsTable: TableField = {
  key: "kits",
  label: "Prototype fidelity, sourcing and kitting",
  type: "table",
  required: true,
  startsWithRow: LEAST.kits,
  leastRows: LEAST.kits,
  confirmRemove: true,
  rowName: { column: "id", fallback: "Kit" },
  columns: [
    {
      key: "id",
      label: "Src ID",
      type: "text",
      numbered: { prefix: "SRC-", digits: 2, keptIn: "lastKit" },
    },
    typed("name", "Subsystem / Kit Package", "text"),
    {
      key: "parts",
      label: "Parts",
      type: "select",
      multiple: true,
      options: [],
      optionsFrom: fromPartsList,
      showUnpicked: "Parts in no kit",
      required: true,
    },
    {
      key: "tier",
      label: "Fidelity Tier",
      type: "select",
      options: [...fidelityTiers],
      required: true,
    },
    {
      key: "makeBuy",
      label: "Make / Buy",
      type: "select",
      options: [...makeBuyOptions],
      required: true,
    },
    typed("quantity", "Proto Qty", "number"),
    typed("cost", "Est. Cost (GHS)", "number"),
    {
      key: "certified",
      label: "Cert/BOM OK?",
      type: "select",
      options: [YES, NO, PENDING],
      startsAs: PENDING,
      tones: { [YES]: "good", [NO]: "bad" },
      required: true,
    },
    {
      key: "status",
      label: "Kit Status",
      type: "select",
      options: [...kitStatuses],
      startsAs: PENDING,
      tones: { [KITTED]: "good" },
      required: true,
    },
  ],
}

export const stepsTable: TableField = {
  key: "steps",
  label: "Build traveler and workshop hold points",
  type: "table",
  required: true,
  startsWithRow: LEAST.steps,
  leastRows: LEAST.steps,
  confirmRemove: true,
  movableRows: true,
  rowName: { column: "id", fallback: "Step" },
  columns: [
    {
      key: "id",
      label: "Step ID",
      type: "text",
      numbered: { prefix: "TRV-", digits: 2, keptIn: "lastStep" },
    },
    typed("operation", "Workshop Operation & Sequence", "longText"),
    owner,
    {
      key: "filesReady",
      label: "DXF/STEP OK?",
      type: "select",
      options: [YES, NO],
      startsAs: NO,
      tones: { [YES]: "good" },
      required: true,
    },
    typed("holdPoint", "QC Hold Point", "text"),
    typed("estimatedHours", "Est. Hrs", "number"),
    typed("actualHours", "Actual Hrs", "number"),
    {
      key: "status",
      label: "Traveler Status",
      type: "select",
      options: [...stepStatuses],
      startsAs: NOT_STARTED,
      tones: { [COMPLETE]: "good" },
      required: true,
    },
  ],
}

export const deviationsTable: TableField = {
  key: "deviations",
  label: "Assembly deviations and field changes",
  type: "table",
  required: false,
  confirmRemove: true,
  rowName: { column: "id", fallback: "Deviation" },
  columns: [
    {
      key: "id",
      label: "Dev ID",
      type: "text",
      numbered: { prefix: "DEV-", digits: 2, keptIn: "lastDeviation" },
    },
    {
      key: "part",
      label: "Affected Part",
      type: "select",
      options: [],
      optionsFrom: fromPartsList,
      storesId: true,
      required: true,
    },
    typed("type", "Deviation Type", "text"),
    typed("observation", "As-Built Workshop Observation", "longText"),
    {
      key: "cadSynced",
      label: "CAD Rev B Sync?",
      type: "select",
      options: [YES, PENDING, NO],
      startsAs: PENDING,
      tones: { [YES]: "good", [NO]: "bad" },
      required: true,
    },
    {
      key: "severity",
      label: "Severity",
      type: "select",
      options: [...severities],
      required: true,
    },
    owner,
    {
      key: "status",
      label: "Status",
      type: "select",
      options: [OPEN, CLOSED],
      startsAs: OPEN,
      tones: { [CLOSED]: "good" },
      required: true,
    },
  ],
}

export const safetyTable: TableField = {
  key: "checks",
  label: "Safety and fit checks before power-on",
  type: "table",
  required: true,
  startsWithRow: LEAST.checks,
  leastRows: LEAST.checks,
  confirmRemove: true,
  rowName: { column: "id", fallback: "Check" },
  columns: [
    {
      key: "id",
      label: "Fit ID",
      type: "text",
      numbered: { prefix: "FIT-", digits: 2, keptIn: "lastCheck" },
    },
    typed("item", "Safety / Fit Check Item", "text"),
    typed("target", "Acceptance Target", "text"),
    typed("measured", "Observed Measurement", "text"),
    typed("method", "Method / Gauge", "text"),
    owner,
    {
      key: "result",
      label: "Result",
      type: "select",
      options: [PASS, FAIL, PENDING],
      startsAs: PENDING,
      tones: { [PASS]: "good", [FAIL]: "bad" },
      warnsOn: [FAIL],
      required: true,
    },
    {
      key: "clearance",
      label: "Clearance",
      type: "select",
      options: [CLEARED, HOLD],
      systemFilled: true,
      wraps: true,
      tones: { [CLEARED]: "good" },
    },
  ],
}
