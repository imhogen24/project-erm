import type { ToolInput } from "@imhogen/engine/tools/define-tool"

import { roleTitle, teamRoles } from "@/lib/role-names"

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

const SOURCE = "Project form"

export const boundaryRows = [
  { id: "BND-01", parameter: "Process Start Trigger", source: SOURCE },
  { id: "BND-02", parameter: "Process End Boundary", source: SOURCE },
  { id: "BND-03", parameter: "Assessment Objective", source: SOURCE },
  { id: "BND-04", parameter: "Excluded Areas", source: SOURCE },
]

// The students. No student may record a supervisor's check, so SUP is not offered.
const students = ["PL", ...teamRoles] as const

const text = (key: string, label: string): ColumnInput => ({
  key,
  label,
  type: "text",
  required: true,
})

const longText = (key: string, label: string): ColumnInput => ({
  key,
  label,
  type: "longText",
  required: true,
})

const pick = (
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
const keptId = (
  label: string,
  prefix: string,
  keptIn: string
): ColumnInput => ({
  key: "id",
  label,
  type: "text",
  numbered: { prefix, digits: 2, keptIn },
})

export const boundaryColumns: ColumnInput[] = [
  { key: "id", label: "Boundary ID", type: "text" },
  { key: "parameter", label: "Boundary Parameter", type: "text" },
  longText("detail", "Detail / Target Value"),
  {
    key: "verifiedBy",
    label: "Verified By",
    type: "select",
    multiple: true,
    options: [...students],
    optionNames: Object.fromEntries(
      students.map((role) => [role, roleTitle(role)])
    ),
    required: true,
  },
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

export const observationColumns: ColumnInput[] = [
  keptId("Obs ID", "OBS-", "lastObservation"),
  {
    key: "date",
    label: "Date",
    type: "date",
    notFuture: true,
    required: true,
  },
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
