import type { Column, TableField } from "@imhogen/engine/tools/define-tool"

import { studentRoles } from "@/db/schema/lists"
import { roleTitle } from "@/lib/role-names"
import { CONSTR_REQS, DEFINITIVE_SPEC, VV_CHARTER } from "@/lib/tool-id"

import {
  FAIL,
  LEAST,
  methods,
  NO,
  OPEN,
  PASS,
  reRunStatuses,
  YES,
} from "./lists"

// The tables of 02D as data. The screens, their sums and the checks (lib/simulation.ts)
// read the same ones.

const typed = (
  key: string,
  label: string,
  type: "text" | "longText" | "number"
): Column => ({ key, label, type, required: true })

const workedOut = (key: string, label: string): Column => ({
  key,
  label,
  type: "text",
  systemFilled: true,
  wraps: true,
  isShort: true,
})

const yesOrNo = (key: string, label: string): Column => ({
  key,
  label,
  type: "select",
  options: [YES, NO],
  startsAs: NO,
  required: true,
})

export const materialsTable: TableField = {
  key: "materials",
  label: "CAE material library",
  type: "table",
  required: true,
  startsWithRow: LEAST.materials,
  leastRows: LEAST.materials,
  confirmRemove: true,
  columns: [
    {
      key: "id",
      label: "Mat ID",
      type: "text",
      numbered: { prefix: "VVM-", digits: 2, keptIn: "lastMaterial" },
    },
    typed("name", "Material Grade & Use", "text"),
    {
      key: "parts",
      label: "Assigned Parts",
      type: "select",
      multiple: true,
      options: [],
      optionsFrom: [
        {
          tool: DEFINITIVE_SPEC,
          field: "parts",
          column: "id",
          describedBy: "name",
        },
      ],
    },
    typed("elastic", "Elastic E (GPa)", "number"),
    typed("poisson", "Poisson nu", "number"),
    typed("yield", "Yield Sy (MPa)", "number"),
    typed("targetFactor", "Target FoS", "number"),
    workedOut("allowable", "Allowable (MPa)"),
    yesOrNo("locked", "Locked?"),
  ],
}

export const loadCasesTable: TableField = {
  key: "cases",
  label: "Simulation load cases",
  type: "table",
  required: true,
  startsWithRow: LEAST.cases,
  leastRows: LEAST.cases,
  confirmRemove: true,
  columns: [
    {
      key: "id",
      label: "Sim ID",
      type: "text",
      numbered: { prefix: "SIM-", digits: 2, keptIn: "lastCase" },
    },
    typed("part", "Target Part / Sub-Assembly", "text"),
    {
      key: "material",
      label: "Material",
      type: "select",
      options: [],
      optionsFrom: [
        { field: materialsTable.key, column: "id", describedBy: "name" },
      ],
      storesId: true,
      required: true,
    },
    {
      key: "methods",
      label: "Analysis Method",
      type: "select",
      multiple: true,
      options: [...methods],
      required: true,
    },
    {
      key: "loads",
      label: "Loads Covered",
      type: "select",
      multiple: true,
      options: [],
      optionsFrom: [
        {
          tool: CONSTR_REQS,
          field: "loads",
          column: "id",
          describedBy: "loadCase",
        },
      ],
      showUnpicked: "Loads in no case",
      required: true,
    },
    typed("applied", "Applied Load / Excitation", "longText"),
    typed("conditions", "Boundary Conditions (Fixed / Contact)", "longText"),
    typed("maxDeflection", "Max Deflection (mm)", "number"),
    yesOrNo("deFeatured", "De-Featured?"),
    yesOrNo("bcsLocked", "BCs Locked?"),
  ],
}

// One row for each load case. What is typed stays with the case's ID
// (lib/followed-rows.ts).
export const resultsTable: TableField = {
  key: "results",
  label: "Simulation results",
  type: "table",
  required: true,
  rowsFrom: { tool: VV_CHARTER, field: loadCasesTable.key, keyedBy: "id" },
  columns: [
    {
      key: "id",
      label: "Sim ID",
      type: "text",
      systemFilled: true,
      isShort: true,
    },
    {
      key: "part",
      label: "Target Part / Sub-Assembly",
      type: "text",
      systemFilled: true,
    },
    typed("stress", "Peak Stress (MPa)", "number"),
    workedOut("yield", "Yield Sy (MPa)"),
    workedOut("factor", "Actual FoS"),
    typed("deflection", "Max Defl (mm)", "number"),
    workedOut("allowed", "Allowed Defl (mm)"),
    // Needed only where the case has Modal or Harmonic, which is on the other screen
    // (`resultProblems` in lib/simulation.ts).
    { key: "mode", label: "1st Mode (Hz)", type: "number" },
    {
      key: "result",
      label: "Result",
      type: "select",
      options: [PASS, FAIL],
      systemFilled: true,
      wraps: true,
      tones: { [PASS]: "good", [FAIL]: "bad" },
      warnsOn: [FAIL],
    },
  ],
}

export const hotspotsTable: TableField = {
  key: "hotspots",
  label: "Hotspot modifications and re-runs",
  type: "table",
  required: true,
  startsWithRow: LEAST.hotspots,
  leastRows: LEAST.hotspots,
  confirmRemove: true,
  columns: [
    {
      key: "id",
      label: "Opt ID",
      type: "text",
      numbered: { prefix: "OPT-", digits: 2, keptIn: "lastHotspot" },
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
      required: true,
    },
    typed("hotspot", "Hotspot", "text"),
    typed("change", "Root Cause & CAD Modification", "longText"),
    typed("factorBefore", "Pre-Mod FoS", "number"),
    workedOut("factorAfter", "Post-Mod FoS"),
    workedOut("modeAfter", "Post Mode (Hz)"),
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
      key: "status",
      label: "Re-Run Status",
      type: "select",
      options: [...reRunStatuses],
      startsAs: OPEN,
      required: true,
    },
  ],
}
