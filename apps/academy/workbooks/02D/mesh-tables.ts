import type { Column, TableField } from "@imhogen/engine/tools/define-tool"

import { MATH_GROUPS, VV_CHARTER } from "@/lib/tool-id"

import { INVESTIGATE, LEAST, PASS, REFINE_MESH } from "./lists"
import { loadCasesTable } from "./tables"

// The tables of P4.2 Mesh & Parity as pure data (no defineTool call), so lib/mesh-parity.ts
// can read them without loading the app definition.

const workedOut = (key: string, label: string): Column => ({
  key,
  label,
  type: "text",
  systemFilled: true,
  wraps: true,
  isShort: true,
})

const positiveNumber = (key: string, label: string): Column => ({
  key,
  label,
  type: "number",
  positive: true,
  required: true,
})

export const meshStudyTable: TableField = {
  key: "meshStudy",
  label: "Mesh convergence study",
  type: "table",
  required: true,
  startsWithRow: LEAST.mesh,
  leastRows: LEAST.mesh,
  confirmRemove: true,
  rowName: { column: "id", fallback: "Mesh" },
  columns: [
    {
      key: "id",
      label: "Mesh ID",
      type: "text",
      numbered: { prefix: "MSH-", digits: 2, keptIn: "lastMesh" },
    },
    {
      key: "loadCase",
      label: "Load Case",
      type: "select",
      options: [],
      optionsFrom: [
        {
          tool: VV_CHARTER,
          field: loadCasesTable.key,
          column: "id",
          describedBy: "part",
        },
      ],
      storesId: true,
      unique: true,
      showUnpicked: "Cases with no mesh study",
      required: true,
    },
    positiveNumber("mediumNodes", "Medium Nodes"),
    positiveNumber("fineNodes", "Fine Nodes"),
    positiveNumber("mediumStress", "Med Stress (MPa)"),
    positiveNumber("fineStress", "Fine Stress (MPa)"),
    workedOut("delta", "Delta (%)"),
    {
      key: "result",
      label: "Result",
      type: "select",
      options: [PASS, REFINE_MESH],
      systemFilled: true,
      wraps: true,
      tones: { [PASS]: "good", [REFINE_MESH]: "bad" },
      warnsOn: [REFINE_MESH],
    },
  ],
}

export const parityTable: TableField = {
  key: "parity",
  label: "Hand calculation against FEA",
  type: "table",
  required: true,
  startsWithRow: LEAST.parity,
  leastRows: LEAST.parity,
  confirmRemove: true,
  rowName: { column: "id", fallback: "Parity" },
  columns: [
    {
      key: "id",
      label: "Parity ID",
      type: "text",
      numbered: { prefix: "PAR-", digits: 2, keptIn: "lastParity" },
    },
    {
      key: "calculation",
      label: "Hand Calculation",
      type: "select",
      options: [],
      optionsFrom: [
        {
          tool: MATH_GROUPS,
          field: "calculations",
          column: "id",
          describedBy: "purpose",
        },
      ],
      storesId: true,
      unique: true,
      required: true,
    },
    workedOut("unit", "Unit"),
    workedOut("handResult", "Hand Result"),
    positiveNumber("feaResult", "FEA Result"),
    workedOut("variance", "Variance (%)"),
    {
      key: "result",
      label: "Result",
      type: "select",
      options: [PASS, INVESTIGATE],
      systemFilled: true,
      wraps: true,
      tones: { [PASS]: "good", [INVESTIGATE]: "bad" },
      warnsOn: [INVESTIGATE],
    },
  ],
}
