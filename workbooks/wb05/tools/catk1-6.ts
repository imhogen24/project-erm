import { defineTool } from "@/server/tools/define-tool"

import { sheetTable } from "./sheet-table"

const references = "Reference documents"

const decisions = ["Approved", "Revise", "Reject"]

// The specification categories and how many rows each starts with, as the
// sheet lists them.
export const specificationCategories: [string, number][] = [
  ["Purpose", 4],
  ["Function Properties", 4],
  ["Function-Determined Properties", 4],
  ["Operational Properties", 4],
  ["Manufacturing", 4],
  ["Distribution", 4],
  ["End-of-Life", 2],
]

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

// The design specifications with the P2 design plan strategy, the sixth and
// last requirements tool of Workbook 5, on Tier 1 only, opened once CATK1.5
// locks. One record in two parts. (a) The LE writes the specifications,
// numbered DS-001 to DS-026 under fixed categories, then any rows they add,
// each linked to the requirements of CATK1.3, CATK1.4 and CATK1.5 it comes
// from. (b) The LE marks the eight P2 steps Complete and submits. The HE
// fills the review summary and the overall decision: Approved approves and
// locks it; Revise or Reject sends it back with the Reviewer Comments.
export const catk16 = defineTool({
  id: "CATK1.6",
  name: "Design Specifications (with P2 Design Plan Strategy)",
  workbook: "wb05",
  tier: 1,
  parts: [
    { key: "a", title: "(a) Design Specifications" },
    { key: "b", title: "(b) P2 Design Plan Strategy" },
  ],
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
      key: "specifications",
      label: "DESIGN SPECIFICATION TABLE",
      type: "table",
      required: true,
      part: "a",
      fixedRows: specificationCategories.flatMap(([category, count]) =>
        Array.from({ length: count }, () => ({ category }))
      ),
      columns: [
        {
          key: "specificationId",
          label: "Specification ID",
          type: "text",
          numbered: { prefix: "DS-", digits: 3 },
        },
        {
          key: "category",
          label: "Specification Category",
          type: "select",
          required: true,
          options: specificationCategories.map(([category]) => category),
        },
        {
          key: "statement",
          label: "Specification Statement",
          type: "longText",
          required: true,
        },
        {
          key: "target",
          label: "Target Value / Range",
          type: "text",
          required: true,
        },
        { key: "unit", label: "Unit", type: "text", required: true },
        {
          key: "measurementMethod",
          label: "Measurement Method",
          type: "text",
          required: true,
        },
        {
          key: "sourceRequirement",
          label: "Source Requirement (CATK1.3/1.4/1.5)",
          type: "select",
          required: true,
          multiple: true,
          options: [],
          optionsFrom: [
            {
              tool: "CATK1.3",
              field: "requirements",
              column: "requirementId",
              describedBy: "statement",
            },
            {
              tool: "CATK1.4",
              field: "requirements",
              column: "requirementId",
              describedBy: "statement",
            },
            {
              tool: "CATK1.5",
              field: "requirements",
              column: "requirementId",
              describedBy: "statement",
            },
          ],
        },
        {
          key: "systemElement",
          label: "System Element (Input/Process/Operator/Output)",
          type: "select",
          required: true,
          options: ["Input", "Process", "Operator", "Output"],
        },
        {
          key: "propertyClass",
          label: "Class of Properties",
          type: "select",
          required: true,
          options: [
            "Functional",
            "Performance",
            "Energy",
            "Material",
            "Geometry",
            "Structural",
            "Ergonomic",
            "Economic",
            "Environmental",
            "Political",
            "Cultural",
            "Safety",
            "Manufacturability",
            "Reliability",
            "Information",
          ],
        },
        {
          key: "priority",
          label: "Priority (F/S/W)",
          type: "select",
          required: true,
          options: ["F", "S", "W"],
        },
      ],
    },
    {
      ...sheetTable(
        "categoryGuide",
        "SPECIFICATION CATEGORY GUIDE",
        [
          ["category", "Category"],
          ["description", "Description"],
        ],
        [
          ["Purpose", "Overall objective of the system"],
          ["Function Properties", "Core functions the system must perform"],
          [
            "Function-Determined Properties",
            "Properties derived from function (e.g. force, flow, speed)",
          ],
          ["Operational Properties", "Conditions under which system operates"],
          ["Manufacturing", "Production-related specifications"],
          ["Distribution", "Transportation and logistics requirements"],
          ["End-of-Life", "Disposal, recycling or reuse considerations"],
        ]
      ),
      part: "a",
    },
    {
      ...sheetTable(
        "systemFactors",
        "SYSTEM FACTOR INTEGRATION",
        [
          ["factorType", "Factor Type"],
          ["description", "Description"],
        ],
        [
          ["Human System", "Usability, ergonomics, safety"],
          ["Technical System", "Engineering and structural properties"],
          ["Environmental System", "Environmental conditions and impact"],
          ["Information System", "Data, signals, and communication"],
        ],
        true
      ),
      part: "a",
    },
    {
      ...sheetTable(
        "controlCheckpoints",
        "CONTROL CHECKPOINTS",
        [
          ["controlPoint", "Control Point"],
          ["requirement", "Requirement"],
          ["responsible", "Responsible"],
        ],
        [
          ["Completeness", "All specifications defined", "Engineer"],
          ["Accuracy", "Targets must be realistic", "Technical Lead"],
          [
            "Traceability",
            "All specs must link to requirements",
            "Design Lead",
          ],
          ["Validation", "Must be testable", "Reviewer"],
          ["Approval", "Must be approved before CATK2", "Program Lead"],
        ]
      ),
      part: "a",
    },
    {
      key: "planSteps",
      label: "P2 — DESIGN WORK PLANNING & STRATEGY",
      type: "table",
      part: "b",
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
      part: "b",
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
      part: "b",
      section: "Overall decision",
      options: decisions,
    },
    {
      key: "reviewerComments",
      label: "Reviewer Comments",
      type: "longText",
      part: "b",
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
