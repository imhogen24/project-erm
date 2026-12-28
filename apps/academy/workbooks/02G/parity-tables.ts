import type { TableField } from "@imhogen/engine/tools/define-tool"

import type { Workbook } from "@/db/workbook-list"
import { phaseTitle, routes } from "@/lib/project-routes"
import { MASTER_SPEC } from "@/lib/tool-id"

// Pure data for 02G-P7.1 Parity & TDP Index (no defineTool call), so
// lib/parity-index.ts can import its tables and constants without loading the app
// definition.

export const VERIFIED = "Verified"

export const VERIFIED_THESIS_ONLY = "Verified, thesis only"

export const CHANGE_TO_CHECK = "Change to check"

export const BEING_CHANGED = "Being changed"

export const SHOWN = "Shown"

export const EXPLAINED = "Explained"

export const NOT_MET = "Not met"

export const TO_EXPLAIN = "To explain"

export const PENDING = "Pending"

export const PASS = "Pass"

export const FAIL = "Fail"

export const NONE = "None"

export const PARITY_VERIFIED = "100% parity verified"

export const PARITY_NOT_VERIFIED = "Not verified yet"

export const DELIVERABLE_PHASES: readonly {
  workbook: Workbook
  shortPhase: string
  phase: string
  gate: string
  output: string
  owner: string
}[] = (() => {
  const details: Partial<Record<Workbook, { output: string; owner: string }>> =
    {
      "02A": {
        output:
          "Design brief, life phases, requirements, master specification and work plan",
        owner: "PL, DE",
      },
      "02B": {
        output:
          "Function structure, morphological matrix, Believe and Pugh winner",
        owner: "DE",
      },
      "02C": {
        output: "Requirements, constructional groups, calculations and layout",
        owner: "DE, AN",
      },
      "02D": {
        output: "Mesh study, comparison with hand calculations and hotspots",
        owner: "AN",
      },
      "02E": {
        output: "Costed parts list, assembly tree and checked drawings",
        owner: "CA",
      },
      "02F": {
        output: "Prototype build, safety checks, tests and change orders",
        owner: "TE",
      },
    }

  return routes["AC-PD"].phases.slice(0, -1).map((phase) => ({
    workbook: phase.workbook,
    shortPhase: `P${phase.number}`,
    phase: phaseTitle(phase),
    gate: phase.gate,
    output: details[phase.workbook]!.output,
    owner: details[phase.workbook]!.owner,
  }))
})()

export const AUDIT_IDS = ["QA-01", "QA-02", "QA-03", "QA-04", "QA-05"] as const

export type AuditId = (typeof AUDIT_IDS)[number]

export const AUDIT_ROWS: readonly {
  id: AuditId
  dimension: string
  compareByHand: string
  reference: string
}[] = [
  {
    id: "QA-01",
    dimension: "P1 specification and P2 concept",
    compareByHand: "The winning concept still answers the master specification",
    reference: "Eder P1–P4 / ISO 29148",
  },
  {
    id: "QA-02",
    dimension: "P2 concept and P3 layout",
    compareByHand:
      "Every organ and calculation is found in the constructional groups",
    reference: "Eder P5a/b / Shigley",
  },
  {
    id: "QA-03",
    dimension: "P3 calculations and P4 simulation",
    compareByHand:
      "The simulation used the loads and results of the hand calculations",
    reference: "ASME V&V 10-2019",
  },
  {
    id: "QA-04",
    dimension: "P4 simulation and P5 parts list and drawings",
    compareByHand:
      "Changes from the simulation are in the parts list and on the drawings",
    reference: "ISO 129-1",
  },
  {
    id: "QA-05",
    dimension: "P5 drawings and P6 prototype",
    compareByHand:
      "The prototype, its deviations and change orders match the Rev B drawings",
    reference: "Ulrich Ch. 14 / ISO 9001",
  },
]

export const deliverablesTable: TableField = {
  key: "deliverables",
  label: "Deliverables index",
  type: "table",
  required: false,
  readOnly: true,
  fixedRows: DELIVERABLE_PHASES.map(({ phase, gate, output, owner }) => ({
    phase,
    gate,
    output,
    owner,
  })),
  columns: [
    { key: "phase", label: "Phase", type: "text" },
    { key: "gate", label: "Exit gate", type: "text" },
    { key: "output", label: "Core output", type: "text" },
    { key: "owner", label: "Owner", type: "text" },
    {
      key: "version",
      label: "Version",
      type: "text",
      systemFilled: true,
      isShort: true,
    },
    {
      key: "status",
      label: "Phase status",
      type: "select",
      options: [VERIFIED, VERIFIED_THESIS_ONLY, CHANGE_TO_CHECK, BEING_CHANGED],
      systemFilled: true,
      wraps: true,
      tones: {
        [VERIFIED]: "good",
        [CHANGE_TO_CHECK]: "bad",
        [BEING_CHANGED]: "bad",
      },
      warnsOn: [CHANGE_TO_CHECK, BEING_CHANGED],
    },
  ],
}

export const specificationsTable: TableField = {
  key: "specifications",
  label: "Specifications and how each is shown to be met",
  type: "table",
  required: false,
  rowsFrom: { tool: MASTER_SPEC, field: "specifications", keyedBy: "id" },
  rowName: { column: "id", fallback: "Specification" },
  columns: [
    {
      key: "id",
      label: "Spec ID",
      type: "text",
      systemFilled: true,
      isShort: true,
    },
    {
      key: "parameter",
      label: "Parameter",
      type: "text",
      systemFilled: true,
      wraps: true,
    },
    {
      key: "target",
      label: "Target",
      type: "text",
      systemFilled: true,
      wraps: true,
    },
    {
      key: "shownBy",
      label: "Shown by",
      type: "text",
      systemFilled: true,
      wraps: true,
    },
    {
      key: "otherwise",
      label: "How it is shown otherwise",
      type: "longText",
    },
    {
      key: "state",
      label: "State",
      type: "select",
      options: [SHOWN, EXPLAINED, NOT_MET, TO_EXPLAIN],
      systemFilled: true,
      wraps: true,
      tones: {
        [SHOWN]: "good",
        [NOT_MET]: "bad",
        [TO_EXPLAIN]: "bad",
      },
      warnsOn: [NOT_MET, TO_EXPLAIN],
    },
  ],
}

export const auditsTable: TableField = {
  key: "audits",
  label: "Cross-phase audit",
  type: "table",
  required: true,
  onlyFixedRows: true,
  fixedRows: AUDIT_ROWS.map((row) => ({ ...row })),
  rowName: { column: "id", fallback: "Audit" },
  columns: [
    { key: "id", label: "Audit ID", type: "text" },
    { key: "dimension", label: "What must agree", type: "text" },
    { key: "compareByHand", label: "Compare by hand", type: "text" },
    { key: "reference", label: "Reference", type: "text" },
    {
      key: "brokenLinks",
      label: "Broken links",
      type: "text",
      systemFilled: true,
      wraps: true,
    },
    {
      key: "openPoints",
      label: "Open points",
      type: "text",
      systemFilled: true,
      wraps: true,
    },
    {
      key: "check",
      label: "Team's check",
      type: "select",
      options: [PENDING, PASS, FAIL],
      startsAs: PENDING,
      tones: { [PASS]: "good", [FAIL]: "bad" },
      required: true,
    },
    {
      key: "explanation",
      label: "Explanation or corrective action",
      type: "longText",
    },
    {
      key: "result",
      label: "QA result",
      type: "select",
      options: [PASS, PENDING, FAIL],
      systemFilled: true,
      wraps: true,
      tones: { [PASS]: "good", [FAIL]: "bad" },
      warnsOn: [FAIL],
    },
  ],
}
