import type { Column, TableField } from "@imhogen/engine/tools/define-tool"

import { EQUIPMENT } from "@/lib/equipment"
import {
  CONTROL_LIMITS,
  EQUIPMENT_SCHEDULE,
  HAZOP_MATRIX,
  INSTRUMENT_PID,
} from "@/lib/tool-id"

import {
  keptId,
  list,
  longText,
  NO,
  OPEN,
  resultOf,
  rolePick,
  text,
  workedOut,
  YES,
} from "../settled-tables"
import { INSTRUMENTS, NOTHING } from "./instrument-tables"
import { INTERLOCKS } from "./tables"

// The tables and constants of P5.3 and P5.4, with no defineTool call, so pure
// functions in lib/ can import them without loading the app definition.

export const RISK_REFERENCE = "riskReference"

export const HAZARDS = "hazards"

export const SIS_LAYERS = "layers"

export const PHASE_SUMMARY = "phaseSummary"

export const LEAST_HAZARDS = 8

export const LEAST_SIS_LAYERS = 5

export const LOW = "Low"

export const MEDIUM = "Medium"

export const HIGH = "High"

export const CRITICAL = "Critical"

export const riskTiers = [LOW, MEDIUM, HIGH, CRITICAL] as const

export type RiskTier = (typeof riskTiers)[number]

export const IN_REVIEW = "In Review"

export const CLOSED = "Closed"

export const PENDING = "Pending"

export const VERIFIED = "Verified"

export const PASSED = "Passed"

export const NOT_YET = "Not yet"

export const SCORES = ["1", "2", "3", "4", "5"]

export const severityNames = {
  "1": "1 Negligible",
  "2": "2 Minor injury or small loss",
  "3": "3 Injury or batch loss",
  "4": "4 Serious injury or fire",
  "5": "5 Fatality or dust explosion",
} satisfies Record<string, string>

export const likelihoodNames = {
  "1": "1 Rare",
  "2": "2 Possible",
  "3": "3 Possible, about once a year",
  "4": "4 Likely, about once a month",
  "5": "5 Frequent",
} satisfies Record<string, string>

const scorePick = (
  key: string,
  label: string,
  optionNames: Record<string, string>
): Column => ({
  key,
  label,
  type: "select",
  options: SCORES,
  optionNames,
  required: true,
})

const short = (key: string, label: string) => ({
  ...workedOut(key, label),
  isShort: true as const,
})

const tierAnswers = {
  [LOW]: "good",
  [MEDIUM]: null,
  [HIGH]: "bad",
  [CRITICAL]: "bad",
  [NOTHING]: null,
} as const

export const riskReferenceRows = [
  {
    score: "1–4",
    tier: LOW,
    severity: "1: Negligible / Minor scrape",
    likelihood: "1: Rare (<1/10 yr)",
    asksFor: "Routine SOP & standard PPE; monitor during commissioning",
    submission: "Allowed",
  },
  {
    score: "5–9",
    tier: MEDIUM,
    severity: "2–3: Minor injury / batch loss",
    likelihood: "2–3: Possible (1/yr)",
    asksFor: "Engineering control or alarm",
    submission: "Allowed with a safeguard",
  },
  {
    score: "10–14",
    tier: HIGH,
    severity: "4: Serious injury / fire risk",
    likelihood: "3–4: Likely (1/mo)",
    asksFor: "Independent safeguard / interlock; must reduce to 9 or less",
    submission: "Blocked",
  },
  {
    score: "15–25",
    tier: CRITICAL,
    severity: "5: Fatality / dust explosion",
    likelihood: "4–5: Frequent",
    asksFor: "Immediate redesign or IEC 61511 SIS; zero tolerance",
    submission: "Blocked",
  },
]

export const riskReferenceTable: TableField = {
  key: RISK_REFERENCE,
  label: "Risk scoring reference",
  type: "table",
  required: false,
  readOnly: true,
  fixedRows: riskReferenceRows.map((row) => ({ ...row })),
  columns: [
    { key: "score", label: "Risk Score", type: "text" },
    { key: "tier", label: "Risk Tier", type: "text" },
    { key: "severity", label: "Severity", type: "text" },
    { key: "likelihood", label: "Likelihood", type: "text" },
    { key: "asksFor", label: "What it asks for", type: "longText" },
    { key: "submission", label: "Submission", type: "text" },
  ],
}

export const hazardsTable: TableField = {
  key: HAZARDS,
  label: "Node-by-node HAZOP deviation register",
  type: "table",
  required: true,
  startsWithRow: LEAST_HAZARDS,
  leastRows: LEAST_HAZARDS,
  rowName: { column: "id", fallback: "Hazard" },
  confirmRemove: true,
  columns: [
    keptId("HAZ ID", "HAZ-", "lastHazard"),
    text("node", "Study Node"),
    {
      key: "machines",
      label: "Equipment (empty: whole line)",
      type: "select",
      multiple: true,
      options: [],
      optionsFrom: [
        {
          tool: EQUIPMENT_SCHEDULE,
          field: EQUIPMENT,
          column: "id",
          describedBy: "name",
        },
      ],
    },
    text("deviation", "Guideword / Deviation"),
    longText("causeConsequence", "Cause & Consequence"),
    scorePick("initS", "Init S", severityNames),
    scorePick("initL", "Init L", likelihoodNames),
    short("initRisk", "Init Risk"),
    // A high initial risk is normal, so only the residual tier turns the row red.
    resultOf("initTier", "Init Tier", tierAnswers),
    longText("safeguard", "Independent Safeguard / Mitigation"),
    scorePick("resS", "Res S", severityNames),
    scorePick("resL", "Res L", likelihoodNames),
    short("resRisk", "Residual Risk"),
    {
      ...resultOf("resTier", "Residual Tier", tierAnswers),
      warnsOn: [HIGH, CRITICAL],
    },
    list("status", "Status", [OPEN, IN_REVIEW, CLOSED], OPEN, {
      [CLOSED]: "good",
    }),
  ],
}

export const layersTable: TableField = {
  key: SIS_LAYERS,
  label: "IEC 61511 SIS & P&ID redline feedback verification",
  type: "table",
  required: true,
  startsWithRow: LEAST_SIS_LAYERS,
  leastRows: LEAST_SIS_LAYERS,
  rowName: { column: "id", fallback: "Safety layer" },
  confirmRemove: true,
  columns: [
    keptId("SIS ID", "SIS-", "lastLayer"),
    text("requirement", "Safety Layer / Redline Requirement"),
    {
      key: "hazards",
      label: "Linked HAZOP",
      type: "select",
      multiple: true,
      options: [],
      optionsFrom: [
        {
          tool: HAZOP_MATRIX,
          field: HAZARDS,
          column: "id",
          describedBy: "deviation",
        },
      ],
      required: true,
    },
    {
      key: "tags",
      label: "Linked Tag",
      type: "select",
      multiple: true,
      options: [],
      optionsFrom: [
        {
          tool: INSTRUMENT_PID,
          field: INSTRUMENTS,
          column: "tag",
          describedBy: "description",
        },
        {
          tool: CONTROL_LIMITS,
          field: INTERLOCKS,
          column: "id",
          describedBy: "name",
        },
        {
          tool: EQUIPMENT_SCHEDULE,
          field: EQUIPMENT,
          column: "id",
          describedBy: "name",
        },
      ],
      required: true,
    },
    text("method", "Verification Method"),
    list("pidSynced", "P&ID Synced?", [YES, NO], NO, { [YES]: "good" }),
    rolePick("owner", "Owner"),
    { key: "targetDate", label: "Target Date", type: "date", required: true },
    list("status", "Status", [PENDING, VERIFIED], PENDING, {
      [VERIFIED]: "good",
    }),
  ],
}

export const phaseSummaryRows = [
  { dimension: "Control & Limits", source: "P5.1" },
  { dimension: "ISA-5.1 & PLC I/O", source: "P5.2" },
  { dimension: "HAZOP Risk Matrix", source: "P5.3" },
  { dimension: "SIS & P&ID Feedback", source: "P5.4" },
] as const

export const phaseSummaryTable: TableField = {
  key: PHASE_SUMMARY,
  label: "Phase summary",
  type: "table",
  required: false,
  readOnly: true,
  fixedRows: phaseSummaryRows.map((row) => ({ ...row })),
  columns: [
    { key: "dimension", label: "Summary Dimension", type: "text" },
    {
      key: "outcome",
      label: "Outcome",
      type: "longText",
      systemFilled: true,
    },
    { key: "source", label: "Source", type: "text" },
    {
      ...resultOf("status", "Status", { [PASSED]: "good", [NOT_YET]: "bad" }),
      warnsOn: [NOT_YET],
    },
  ],
}
