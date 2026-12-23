import { defineTool } from "@imhogen/engine/tools/define-tool"

const references = "Reference documents"

const decisions = ["Approved", "Revise", "Reject"]

// The eight design-planning steps, fixed as the sheet writes them.
export const planSteps = [
  [
    "P2.1",
    "Technical Process & System Analysis",
    "Analyze and categorize the technical process and system influencing design",
    "Process classification + system understanding",
    "Lead Engineer",
    "Program Lead",
  ],
  [
    "P2.2",
    "Strategy Selection",
    "Define overall strategy, sub-strategies, and operations for critical subsystems",
    "Selected design strategy",
    "Lead Engineer",
    "Program Lead",
  ],
  [
    "P2.3",
    "Degree of Difficulty Assessment",
    "Evaluate complexity and difficulty of design work",
    "Difficulty rating (Low/Med/High)",
    "Technical Lead",
    "Program Lead",
  ],
  [
    "P2.4",
    "Task Allocation",
    "Define tasks for operators and team members",
    "Task responsibility matrix",
    "Project Lead",
    "Program Lead",
  ],
  [
    "P2.5",
    "Design Work Planning (Time-Based)",
    "Plan execution under time constraints",
    "Time-structured execution plan",
    "Project Lead",
    "Program Lead",
  ],
  [
    "P2.6",
    "Cost Estimation",
    "Estimate cost of design and execution",
    "Cost estimate (GHS)",
    "Finance/Admin",
    "Academy Lead",
  ],
  [
    "P2.7",
    "Extended Goals Definition",
    "Define additional outputs (standards, catalogs, forms)",
    "Extended deliverables list",
    "Project Lead",
    "Program Lead",
  ],
  [
    "P2.8",
    "Overall Review",
    "Review entire design plan for completeness and feasibility",
    "Validated execution strategy",
    "Academy Lead",
    "Final Approval",
  ],
]

const stepColumns = [
  "processCode",
  "processStep",
  "description",
  "keyOutput",
  "responsible",
  "approval",
] as const

export const reviewAreas = [
  "Technical Strategy",
  "Feasibility",
  "Time Plan",
  "Cost Estimate",
  "Resource Allocation",
  "Risk Exposure",
]

// The design work planning and strategy, the first P2 tool of Workbook 5,
// on Tier 1 only, opened once P1.6 locks. The LE marks the eight P2 steps
// Complete and submits. The HE fills the review summary and the overall
// decision: Approved approves and locks it; Revise or Reject sends it back
// with the Reviewer Comments.
export const p21 = defineTool({
  id: "P2.1",
  name: "Design Work Planning & Strategy",
  workbook: "wb05",
  tier: 1,
  submitWhen: [
    {
      field: "planSteps",
      column: "status",
      is: "Complete",
      message: "Every P2 step must be Complete",
    },
  ],
  reviewFields: ["reviewSummary", "overallDecision", "reviewerComments"],
  reviewDecides: {
    field: "overallDecision",
    approve: "Approved",
    reason: "reviewerComments",
  },
  fields: [
    {
      key: "planSteps",
      label: "P2 — DESIGN WORK PLANNING & STRATEGY",
      type: "table",
      onlyFixedRows: true,
      fixedRows: planSteps.map((step) =>
        Object.fromEntries(
          stepColumns.map((column, index) => [column, step[index]!])
        )
      ),
      columns: [
        { key: "processCode", label: "Process Code", type: "text" },
        { key: "processStep", label: "Process Step", type: "text" },
        { key: "description", label: "Description", type: "text" },
        { key: "keyOutput", label: "Key Output", type: "text" },
        { key: "responsible", label: "Responsible", type: "text" },
        { key: "approval", label: "Approval", type: "text" },
        {
          key: "status",
          label: "Status",
          type: "select",
          options: ["Pending", "Complete"],
          startsAs: "Pending",
        },
        { key: "remarks", label: "Remarks", type: "text" },
      ],
    },
    {
      key: "reviewSummary",
      label: "P2 — REVIEW SUMMARY",
      type: "table",
      required: true,
      fixedRows: reviewAreas.map((reviewArea) => ({ reviewArea })),
      columns: [
        {
          key: "reviewArea",
          label: "Review Area",
          type: "text",
          required: true,
        },
        {
          key: "keyFindings",
          label: "Key Findings",
          type: "text",
          required: true,
        },
        {
          key: "decision",
          label: "Decision",
          type: "select",
          required: true,
          options: decisions,
        },
        { key: "actionRequired", label: "Action Required", type: "text" },
        {
          key: "responsible",
          label: "Responsible",
          type: "select",
          options: [],
          optionsFromPeople: { from: "project" },
        },
      ],
    },
    {
      key: "overallDecision",
      label: "OVERALL DECISION",
      type: "select",
      required: true,
      section: "Overall decision",
      options: decisions,
    },
    {
      key: "reviewerComments",
      label: "Reviewer Comments",
      type: "longText",
      section: "Overall decision",
    },
    {
      key: "needsAssessment",
      label: "D1.8 Needs Assessment Notes",
      type: "pdfPreview",
      source: { tool: "D1.8" },
      section: references,
    },
    {
      key: "draftScope",
      label: "D1.13 Draft Scope of Work",
      type: "pdfPreview",
      source: { tool: "D1.13" },
      section: references,
    },
    {
      key: "projectBrief",
      label: "D1.15 Project Brief & Draft Budget",
      type: "pdfPreview",
      source: { tool: "D1.15" },
      section: references,
    },
  ],
})
