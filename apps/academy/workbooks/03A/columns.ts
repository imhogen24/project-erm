import type { ToolInput } from "@imhogen/engine/tools/define-tool"

import { roleTitle, teamRoles } from "@/lib/role-names"
import { PROCESS_SEQUENCE, SCOPE_AND_SIPOC } from "@/lib/tool-id"

// The rows and columns of 03A. The screens are made of them, and the counts under
// the tables and the gate read the same ones (lib/process-map.ts), so a row counts
// by the rules it is submitted by.

type TableInput = Extract<ToolInput["fields"][number], { type: "table" }>

export type ColumnInput = TableInput["columns"][number]

export const CONFIRMED = "Confirmed"

export const YES = "Yes"

export const HIGH = "High"

export const LEAST_STAKEHOLDERS = 5

export const LEAST_STAGES = 5

export const LEAST_OBSERVATIONS = 3

export const LEAST_ISSUES = 3

export const LEAST_CORRECTIONS = 3

// What the table of steps opens on. How many it needs is a limit of the project.
export const FIRST_STEPS = 8

export const VALUE_ADDED = "VA"

export const BUSINESS_NVA = "BNVA"

export const NON_VALUE_ADDED = "NVA"

export const OPEN = "Open"

export const CLOSED = "Closed"

// How a screen's check came out, in the baseline.
export const PASSED = "Passed"

export const FAILED = "Failed"

const SOURCE = "Project form"

export const boundaryRows = [
  { id: "BND-01", parameter: "Process Start Trigger", source: SOURCE },
  { id: "BND-02", parameter: "Process End Boundary", source: SOURCE },
  { id: "BND-03", parameter: "Assessment Objective", source: SOURCE },
  { id: "BND-04", parameter: "Excluded Areas", source: SOURCE },
]

// The students. No student may record a supervisor's check, so SUP is not offered.
const students = ["PL", ...teamRoles] as const

export const text = (key: string, label: string): ColumnInput => ({
  key,
  label,
  type: "text",
  required: true,
})

export const longText = (key: string, label: string): ColumnInput => ({
  key,
  label,
  type: "longText",
  required: true,
})

export const pick = (
  key: string,
  label: string,
  options: string[],
  startsAs?: string
): ColumnInput => ({
  key,
  label,
  type: "select",
  options,
  required: true,
  ...(startsAs && { startsAs }),
})

// An ID the server gives a row, which never changes or comes back.
export const keptId = (
  label: string,
  prefix: string,
  keptIn: string
): ColumnInput => ({
  key: "id",
  label,
  type: "text",
  numbered: { prefix, digits: 2, keptIn },
})

// One or more students, each named in full in the list.
export const pickStudents = (key: string, label: string): ColumnInput => ({
  key,
  label,
  type: "select",
  multiple: true,
  options: [...students],
  optionNames: Object.fromEntries(
    students.map((role) => [role, roleTitle(role)])
  ),
  required: true,
})

// A time of 0 is an answer. One below it is refused in lib/process-steps.ts.
const minutes = (key: string, label: string): ColumnInput => ({
  key,
  label,
  type: "number",
  required: true,
})

export const boundaryColumns: ColumnInput[] = [
  { key: "id", label: "Boundary ID", type: "text" },
  { key: "parameter", label: "Boundary Parameter", type: "text" },
  longText("detail", "Detail / Target Value"),
  pickStudents("verifiedBy", "Verified By"),
  { key: "source", label: "Source Ref", type: "text" },
  longText("scopeNote", "Exclusion / Scope Note"),
  pick("status", "Status", [CONFIRMED, "Pending"], "Pending"),
]

export const stakeholderColumns: ColumnInput[] = [
  keptId("STK ID", "STK-", "lastStakeholder"),
  text("stakeholder", "Stakeholder / Role"),
  text("stages", "Process Stage(s)"),
  text("authority", "Authority Level"),
  text("information", "Information Provided"),
  text("channel", "Channel"),
  pick("interviewed", "Interviewed?", [YES, "No", "Scheduled"], "No"),
  { key: "notes", label: "Notes", type: "text" },
]

export const sipocColumns: ColumnInput[] = [
  keptId("SIPOC ID", "SIP-", "lastStage"),
  text("supplier", "Supplier"),
  text("input", "Input"),
  text("stage", "High-Level Process Stage"),
  text("output", "Output"),
  text("customer", "Customer"),
  text("acceptance", "Acceptance Spec"),
  pick("verified", "Verified?", [YES, "No"], "No"),
]

const pastDate: ColumnInput = {
  key: "date",
  label: "Date",
  type: "date",
  notFuture: true,
  required: true,
}

export const observationColumns: ColumnInput[] = [
  keptId("Obs ID", "OBS-", "lastObservation"),
  pastDate,
  pick("shift", "Shift", ["Day", "Night"]),
  text("stage", "Process Stage"),
  pick("method", "Method", [
    "Direct Observation",
    "Operator Interview",
    "Records Review",
    "Photo/Video",
  ]),
  longText("finding", "Observed Reality / Floor Finding"),
  text("witness", "Witness"),
  text("evidence", "Evidence Type"),
  pick("differs", "Differs from SOP?", [YES, "No"]),
]

// The sheet also routes to P4, which this route does not have: P6 changes
// equipment and utilities.
export const issueColumns: ColumnInput[] = [
  keptId("Issue ID", "ISS-", "lastIssue"),
  text("stage", "Process Stage"),
  text("condition", "Operating Condition"),
  longText("impact", "Observed Operational Impact"),
  text("frequency", "Frequency"),
  pick("severity", "Severity", [HIGH, "Medium", "Low"]),
  text("rootCause", "Root Cause Clue"),
  pick("routeTo", "Route To", [
    "P2 Capacity/OEE",
    "P6 Layout & Sim",
    "Custom machine",
    "Quick-Win Fix",
  ]),
]

export const stepColumns: ColumnInput[] = [
  { key: "seq", label: "Seq", type: "text", numbered: true },
  keptId("Step ID", "STP-", "lastStep"),
  text("stage", "Stage"),
  longText("description", "Operation / Step Description"),
  pick("stepType", "Step Type", [
    "Operation",
    "Transport",
    "Inspection",
    "Decision",
    "Storage",
  ]),
  text("inputsOutputs", "Inputs & Outputs"),
  text("equipment", "Equipment / Resource"),
  minutes("cycle", "Cycle (min)"),
  minutes("wait", "Wait (min)"),
  {
    key: "valueClass",
    label: "VA / NVA Class",
    type: "select",
    options: [VALUE_ADDED, BUSINESS_NVA, NON_VALUE_ADDED],
    required: true,
    optionNames: {
      [VALUE_ADDED]: "VA - Value Added",
      [BUSINESS_NVA]: "BNVA - Business NVA",
      [NON_VALUE_ADDED]: "NVA - Non-Value Added",
    },
  },
]

// Which rows of other screens each list of the corrections offers, by the column that
// describes them. lib/process-review.ts reads the same.
export const pickedFrom = {
  stakeholders: [
    {
      tool: SCOPE_AND_SIPOC,
      field: "stakeholders",
      column: "id",
      describedBy: "stakeholder",
    },
  ],
  mapElement: [
    {
      tool: PROCESS_SEQUENCE,
      field: "steps",
      column: "id",
      describedBy: "description",
    },
    {
      tool: SCOPE_AND_SIPOC,
      field: "sipoc",
      column: "id",
      describedBy: "stage",
    },
  ],
}

const pickRows = (
  key: keyof typeof pickedFrom,
  label: string
): ColumnInput => ({
  key,
  label,
  type: "select",
  multiple: true,
  options: [],
  optionsFrom: pickedFrom[key],
  required: true,
})

export const correctionColumns: ColumnInput[] = [
  keptId("Rev ID", "REV-", "lastCorrection"),
  pastDate,
  pickRows("stakeholders", "Stakeholders"),
  pickRows("mapElement", "Map Element"),
  longText("correction", "Correction / Feedback Raised"),
  longText("action", "Action Taken"),
  pickStudents("owner", "Owner"),
  pick("status", "Status", [CLOSED, OPEN], OPEN),
]
