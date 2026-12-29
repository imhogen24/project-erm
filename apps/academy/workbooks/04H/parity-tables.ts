import type { TableField } from "@imhogen/engine/tools/define-tool"

import type { Workbook } from "@/db/workbook-list"
import {
  BEING_CHANGED,
  CHANGE_TO_CHECK,
  FAIL,
  PASS,
  PENDING,
  VERIFIED,
  VERIFIED_THESIS_ONLY,
} from "@/lib/phase-audit"
import { phaseTitle, routes } from "@/lib/project-routes"

// Pure data for 04H-P8.1 Parity & R&D Index (no defineTool call), so
// lib/research-parity.ts can import its tables and constants without loading the app
// definition.

export const NOT_NEEDED = "Not needed"

export const NEEDED = "Yes"

export const SKIPPED = "Skipped"

// What a cell says where there is nothing to say.
export const NOTHING = "-"

export const RESEARCH_AGREES = "100% parity verified"

const details: Partial<Record<Workbook, { output: string; owner: string }>> = {
  "04A": {
    output: "Problems, limits, research questions and hypotheses",
    owner: "DE",
  },
  "04B": { output: "Calibrated instruments and field readings", owner: "TE" },
  "04C": {
    output: "Screened sources, evidence and earlier inventions",
    owner: "DE",
  },
  "04D": {
    output: "Ranked options and how stable the winner is",
    owner: "AN",
  },
  "04E": {
    output: "Readiness, cost, risks and feasibility result",
    owner: "AN",
  },
  "04F": {
    output: "Test plan, test data, uncertainty and verdicts",
    owner: "TE",
  },
  "04G": { output: "Rig, safety inspection and trials", owner: "DE" },
}

// Every phase of the research route before the last.
export const EARLIER_PHASES = routes["AC-RD"].phases
  .slice(0, -1)
  .map((phase) => ({
    workbook: phase.workbook,
    // "P3".
    short: `P${phase.number}`,
    row: {
      phase: phaseTitle(phase),
      gate: phase.gate,
      output: details[phase.workbook]?.output ?? NOTHING,
      owner: details[phase.workbook]?.owner ?? NOTHING,
    },
  }))

export type AuditId = "QA-01" | "QA-02" | "QA-03" | "QA-04" | "QA-05"

export const AUDITS: readonly {
  row: {
    id: AuditId
    dimension: string
    compareByHand: string
    reference: string
    owner: string
  }
  // The earlier phases it compares. It is not needed once one of them is skipped.
  needs: readonly Workbook[]
}[] = [
  {
    row: {
      id: "QA-01",
      dimension: "Research questions, field data and literature",
      compareByHand:
        "Moisture, energy and other values use the same units and basis everywhere",
      reference: "P1, P2, P3",
      owner: "PL",
    },
    needs: ["04A", "04B", "04C"],
  },
  {
    row: {
      id: "QA-02",
      dimension: "Literature, comparison and feasibility",
      compareByHand:
        "The chosen approach fits the evidence and the gaps of the literature",
      reference: "P3, P4, P5",
      owner: "DE",
    },
    needs: ["04C", "04D", "04E"],
  },
  {
    row: {
      id: "QA-03",
      dimension: "Feasibility and experiments",
      compareByHand: "The experiments test the gaps and risks of P5",
      reference: "P5, P6",
      owner: "AN",
    },
    needs: ["04E", "04F"],
  },
  {
    row: {
      id: "QA-04",
      dimension: "Experiments and proof of concept",
      compareByHand:
        "The rig ran at the best settings of the experiments, and its results are within their uncertainty",
      reference: "P6, P7",
      owner: "TE",
    },
    needs: ["04F", "04G"],
  },
  {
    row: {
      id: "QA-05",
      dimension: "Limits of the research",
      compareByHand:
        "The thesis gives no legal advice on patents, and does not call the rig a finished machine",
      reference: "P3, P7",
      owner: "PL",
    },
    // It is about the thesis too, so it stays without a rig.
    needs: ["04C"],
  },
]

export const phaseIndexTable: TableField = {
  key: "phases",
  label: "Phase index",
  type: "table",
  required: false,
  readOnly: true,
  fixedRows: EARLIER_PHASES.map(({ row }) => ({ ...row })),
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
      options: [
        VERIFIED,
        VERIFIED_THESIS_ONLY,
        CHANGE_TO_CHECK,
        BEING_CHANGED,
        SKIPPED,
      ],
      systemFilled: true,
      wraps: true,
      tones: {
        [VERIFIED]: "good",
        [CHANGE_TO_CHECK]: "bad",
        [BEING_CHANGED]: "bad",
      },
      warnsOn: [CHANGE_TO_CHECK, BEING_CHANGED],
    },
    {
      key: "whySkipped",
      label: "Why skipped",
      // It holds the supervisor's whole reason, so it is as wide as a long text.
      type: "longText",
      systemFilled: true,
    },
  ],
}

export const researchAuditsTable: TableField = {
  key: "audits",
  label: "Cross-phase audit",
  type: "table",
  required: true,
  onlyFixedRows: true,
  fixedRows: AUDITS.map(({ row }) => ({ ...row })),
  rowName: { column: "id", fallback: "Audit" },
  columns: [
    { key: "id", label: "Audit ID", type: "text" },
    { key: "dimension", label: "What must agree", type: "text" },
    { key: "compareByHand", label: "Compare by hand", type: "text" },
    { key: "reference", label: "Reference", type: "text" },
    { key: "owner", label: "Owner", type: "text" },
    {
      key: "needed",
      label: "Needed?",
      type: "select",
      options: [NEEDED, NOT_NEEDED],
      systemFilled: true,
      wraps: true,
    },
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
      options: [PASS, PENDING, FAIL, NOT_NEEDED],
      systemFilled: true,
      wraps: true,
      tones: { [PASS]: "good", [FAIL]: "bad" },
      warnsOn: [FAIL],
    },
  ],
}
