import type { Column, TableField } from "@imhogen/engine/tools/define-tool"

import { studentRoles } from "@/db/schema"
import { roleTitle } from "@/lib/role-names"

import { LEAST } from "./lists"

// The lists and tables of EDDMS 7-Gate & QA (02E-P6.3) as pure data (no defineTool
// call), so lib/drawing-qa.ts can read them without loading the app definition.

export const DONE = "Done"

export const WIP = "WIP"

export const NOT_APPLICABLE = "N/A"

// The seven gates every drawing goes through, with the names the ERM gives them.
export const drawingGates = [
  { key: "representation", label: "1. Rep" },
  { key: "presentation", label: "2. Pres" },
  { key: "sheetMetal", label: "3. Sht Metal" },
  { key: "placement", label: "4. Place" },
  { key: "bom", label: "5. BOM" },
  { key: "dimensions", label: "6. Dims" },
  { key: "notes", label: "7. Notes" },
] as const

export const focusAreas = [
  "1. View Arrangements",
  "2. Dimensional Accuracy",
  "3. Technical Notes",
  "4. Styling & Format",
  "5. Title Block & BOM",
] as const

export const PASS = "Pass"

export const FAIL = "Fail"

export const CLOSED = "Closed"

export const PENDING_FIX = "Pending Fix"

export const drawingsTable: TableField = {
  key: "drawings",
  label: "Drawing sheets",
  type: "table",
  required: true,
  startsWithRow: LEAST.drawings,
  leastRows: LEAST.drawings,
  confirmRemove: true,
  rowName: { column: "id", fallback: "Drawing" },
  columns: [
    {
      key: "id",
      label: "Dwg ID",
      type: "text",
      numbered: { prefix: "DWG-", digits: 2, keptIn: "lastDrawing" },
    },
    {
      key: "title",
      label: "Drawing Sheet Title",
      type: "text",
      required: true,
    },
    { key: "revision", label: "Rev", type: "text", required: true },
    ...drawingGates.map(({ key, label }): Column => ({
      key,
      label,
      type: "select",
      options: [DONE, WIP, NOT_APPLICABLE],
      startsAs: WIP,
      required: true,
    })),
    {
      key: "gatesDone",
      label: "Gates Done",
      type: "text",
      systemFilled: true,
      wraps: true,
      isShort: true,
    },
    {
      key: "readyForQa",
      label: "Ready for QA?",
      type: "text",
      systemFilled: true,
      wraps: true,
    },
    {
      key: "file",
      label: "Drawing",
      type: "fileLink",
      accept: "application/pdf,image/*",
    },
  ],
}

export const redlinesTable: TableField = {
  key: "redlines",
  label: "Redline and parity log",
  type: "table",
  required: true,
  startsWithRow: LEAST.checks,
  leastRows: LEAST.checks,
  confirmRemove: true,
  rowName: { column: "id", fallback: "Check" },
  columns: [
    {
      key: "id",
      label: "QA ID",
      type: "text",
      numbered: { prefix: "QA-", digits: 2, keptIn: "lastCheck" },
    },
    {
      key: "focusArea",
      label: "EDDMS Focus Area",
      type: "select",
      options: [...focusAreas],
      required: true,
    },
    {
      key: "sheets",
      label: "Sheets Checked",
      type: "select",
      multiple: true,
      options: [],
      optionsFrom: [
        { field: drawingsTable.key, column: "id", describedBy: "title" },
      ],
      required: true,
      showUnpicked: "Sheets in no check",
    },
    { key: "item", label: "Item Checked", type: "text", required: true },
    {
      key: "finding",
      label: "Audit Finding / Redline Note",
      type: "longText",
      required: true,
    },
    {
      key: "owner",
      label: "Owner",
      type: "select",
      multiple: true,
      options: [...studentRoles],
      optionNames: Object.fromEntries(
        studentRoles.map((role) => [role, roleTitle(role)])
      ),
      required: true,
    },
    {
      key: "result",
      label: "Result",
      type: "select",
      options: [PASS, FAIL],
      tones: { [PASS]: "good", [FAIL]: "bad" },
      required: true,
    },
    {
      key: "status",
      label: "Redline Status",
      type: "select",
      options: [CLOSED, PENDING_FIX],
      startsFrom: {
        column: "result",
        take: { map: { [PASS]: CLOSED, [FAIL]: PENDING_FIX } },
      },
      required: true,
    },
    { key: "action", label: "Action", type: "text", required: true },
  ],
}
