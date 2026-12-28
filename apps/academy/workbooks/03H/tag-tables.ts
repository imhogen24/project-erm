import type { TableField } from "@imhogen/engine/tools/define-tool"

import type { Workbook } from "@/db/workbook-list"
import {
  BEING_CHANGED,
  CHANGE_TO_CHECK,
  FAIL,
  PASS,
  PENDING,
  VERIFIED,
} from "@/lib/phase-audit"
import { phaseTitle, routes } from "@/lib/project-routes"

// Pure data for 03H-P8.1 Tag Parity & Index (no defineTool call), so lib/tag-parity.ts can
// import its tables and constants without loading the app definition.

export const NOT_NEEDED = "Not needed"

export const NEEDED = "Yes"

// What a cell says in a row the route does not need.
export const NOTHING = "-"

export const TAGS_AGREE = "100% tag parity"

type EarlierPhase = {
  workbook: Workbook
  // "P3".
  short: string
  phase: string
  gate: string
  output: string
  owner: string
}

const details: Partial<Record<Workbook, { output: string; owner: string }>> = {
  "03A": {
    output: "Scope, floor log and current process map",
    owner: "PL, DE",
  },
  "03B": {
    output: "Time study, equipment effectiveness and bottleneck",
    owner: "AN",
  },
  "03C": { output: "Flow diagram, mass and energy balance", owner: "DE" },
  "03D": {
    output: "Equipment schedule, datasheets and utilities",
    owner: "DE, AN",
  },
  "03E": { output: "Instruments, P&IDs and hazard study", owner: "AN, CA" },
  "03F": { output: "Hygiene layout and simulation", owner: "CA, AN" },
  "03G": {
    output: "Work instructions, operating limits and lock-out",
    owner: "DE, TE",
  },
}

// Every phase of the two process routes before the last, in the order of their numbers.
export const EARLIER_PHASES: readonly EarlierPhase[] = [
  ...new Map(
    [...routes["AC-PR-A"].phases, ...routes["AC-PR-B"].phases].map((phase) => [
      phase.workbook,
      phase,
    ])
  ).values(),
]
  .toSorted((one, other) => one.number - other.number)
  .flatMap((phase) => {
    const more = details[phase.workbook]

    return more
      ? [
          {
            workbook: phase.workbook,
            short: `P${phase.number}`,
            phase: phaseTitle(phase),
            gate: phase.gate,
            ...more,
          },
        ]
      : []
  })

export type AuditId = "QA-01" | "QA-02" | "QA-03" | "QA-04" | "QA-05"

export const AUDITS: readonly {
  row: {
    id: AuditId
    dimension: string
    compareByHand: string
    reference: string
    owner: string
  }
  // The earlier phases it compares. A route without one of them does not need it.
  needs: readonly Workbook[]
}[] = [
  {
    row: {
      id: "QA-01",
      dimension: "Flow diagram and mass and energy balance",
      compareByHand:
        "Every unit operation and stream on the diagram is in the balance",
      reference: "P3",
      owner: "DE",
    },
    needs: ["03C"],
  },
  {
    row: {
      id: "QA-02",
      dimension: "Balance and equipment",
      compareByHand: "Every machine is sized for the peak case of P3",
      reference: "P3, P4",
      owner: "DE",
    },
    needs: ["03C", "03D"],
  },
  {
    row: {
      id: "QA-03",
      dimension: "Equipment and P&IDs",
      compareByHand:
        "Machines and instruments have the same tags in the lists and on the drawings",
      reference: "P4, P5 / ISA-5.1",
      owner: "CA",
    },
    needs: ["03D", "03E"],
  },
  {
    row: {
      id: "QA-04",
      dimension: "P&IDs and hazard study",
      compareByHand: "The safeguards of the hazard study are on the P&IDs",
      reference: "P5 / IEC 61882",
      owner: "AN",
    },
    needs: ["03D", "03E"],
  },
  {
    row: {
      id: "QA-05",
      dimension: "Layout, simulation and work instructions",
      compareByHand:
        "Every machine stands in the winning layout, and the instructions name it correctly",
      reference: "P6, P7",
      owner: "TE",
    },
    needs: ["03F", "03G"],
  },
]

export const phaseIndexTable: TableField = {
  key: "phases",
  label: "Phase index",
  type: "table",
  required: false,
  readOnly: true,
  fixedRows: EARLIER_PHASES.map(({ phase, gate, output, owner }) => ({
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
      options: [VERIFIED, CHANGE_TO_CHECK, BEING_CHANGED, NOT_NEEDED],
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

export const tagAuditsTable: TableField = {
  key: "audits",
  label: "Tag parity audit",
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
