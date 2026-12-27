import { defineTool } from "@imhogen/engine/tools/define-tool"

import { CAD_CLASH_DFMA, MASTER_SPEC } from "@/lib/tool-id"

import { lastNumber, total, totalInWords } from "../totals"
import { CLEAN, DFMA_ROWS, LEAST, NO, NOT_MET, PASS, WIP, YES } from "./lists"

// S02.3.3: whether the 3D models are clean with zero hard clashes, and the five DFMA
// and specification checks.
export const cadClashDfma = defineTool({
  id: CAD_CLASH_DFMA,
  name: "CAD Clash & DFMA",
  workbook: "02C",
  tier: "both",
  fields: [
    {
      key: "cad",
      label: "CAD check",
      type: "table",
      required: true,
      startsWithRow: LEAST.cad,
      leastRows: LEAST.cad,
      confirmRemove: true,
      columns: [
        {
          key: "id",
          label: "CAD ID",
          type: "text",
          numbered: { prefix: "CAD-", digits: 2, keptIn: "lastCad" },
        },
        {
          key: "packageName",
          label: "Sub-Assembly Package",
          type: "text",
          required: true,
        },
        {
          key: "scope",
          label: "Parametric & Interface Scope",
          type: "text",
          required: true,
        },
        {
          key: "treeClean",
          label: "Tree Clean?",
          type: "select",
          options: [YES, NO],
          required: true,
        },
        {
          key: "clashes",
          label: "Hard Clashes",
          type: "number",
          required: true,
        },
        {
          key: "fitsLocked",
          label: "Fits Locked?",
          type: "select",
          options: [YES, NO],
          required: true,
        },
        {
          key: "bomLines",
          label: "BOM Lines",
          type: "number",
          required: true,
        },
        {
          key: "status",
          label: "Status",
          type: "select",
          options: [CLEAN, WIP],
          systemFilled: true,
          wraps: true,
          tones: { [CLEAN]: "good" },
        },
      ],
    },
    lastNumber("lastCad"),
    totalInWords("cadClean", "Clean"),
    total("hardClashes", "Hard clashes"),
    totalInWords("fitsLocked", "Fits locked"),
    total("bomLines", "BOM lines"),
    {
      key: "dfma",
      label: "DFMA and specification check",
      type: "table",
      required: true,
      onlyFixedRows: true,
      fixedRows: DFMA_ROWS.map((row) => ({ ...row })),
      columns: [
        { key: "id", label: "Audit ID", type: "text" },
        { key: "criterion", label: "Criterion", type: "text" },
        {
          key: "basis",
          label: "Verification Basis",
          type: "text",
          required: true,
        },
        {
          key: "target",
          label: "Target",
          type: "number",
          required: true,
          systemWhen: { column: "id", is: ["DFM-04"] },
        },
        {
          key: "actual",
          label: "Actual",
          type: "number",
          required: true,
          systemWhen: { column: "id", is: ["DFM-01", "DFM-04"] },
        },
        { key: "unit", label: "Unit", type: "text" },
        {
          key: "spec",
          label: "AG-1 Spec",
          type: "select",
          multiple: true,
          options: [],
          optionsFrom: [
            {
              tool: MASTER_SPEC,
              field: "specifications",
              column: "id",
              describedBy: "parameter",
            },
          ],
        },
        {
          key: "result",
          label: "Result",
          type: "select",
          options: [PASS, NOT_MET],
          systemFilled: true,
          wraps: true,
          tones: { [PASS]: "good", [NOT_MET]: "bad" },
          warnsOn: [NOT_MET],
        },
      ],
    },
  ],
})
