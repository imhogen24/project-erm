import { defineTool } from "@imhogen/engine/tools/define-tool"

const problem = "PROBLEM DEFINITION"

const objectives = "OBJECTIVES"

const boundary = "SYSTEM BOUNDARY"

const inputOutput = "INPUT / OUTPUT DEFINITION"

const approval = "APPROVAL SECTION"

// Every person on the project, read each time the record is shown.
const projectPeople = { from: "project" } as const

// The design brief, the first tool of Workbook 5, on Tier 1 only, opened once
// D4.8 locks. The LE fills it in, starting on six stakeholders
// (lib/design-brief), and submits once the problem, the primary objective,
// the system and the three approvers are named. Then the LE signs Prepared
// By, the PM Reviewed By and the HE Approved By, in turn; the HE's signature
// approves and locks it. The PM or the HE can send it back instead.
export const p11 = defineTool({
  id: "P1.1",
  name: "Design Brief",
  workbook: "wb05",
  tier: 1,
  signInTurn: {
    order: ["preparedSignature", "reviewedSignature", "approvedSignature"],
    approves: "approvedSignature",
  },
  fields: [
    {
      key: "problemStatement",
      label: "Problem Statement",
      type: "longText",
      required: true,
      placeholder: "Clear description of the problem being solved",
      section: problem,
    },
    {
      key: "backgroundContext",
      label: "Background Context",
      type: "longText",
      placeholder: "Why this problem exists",
      section: problem,
    },
    {
      key: "currentSolutions",
      label: "Current Solutions",
      type: "longText",
      placeholder: "Existing methods/products addressing the problem",
      section: problem,
    },
    {
      key: "gapIdentified",
      label: "Gap Identified",
      type: "longText",
      placeholder: "What is missing or inefficient in current solutions",
      section: problem,
    },
    {
      key: "primaryObjective",
      label: "Primary Objective",
      type: "longText",
      required: true,
      placeholder: "Main goal of the design",
      section: objectives,
    },
    {
      key: "secondaryObjectives",
      label: "Secondary Objectives",
      type: "longText",
      placeholder: "Supporting goals",
      section: objectives,
    },
    {
      key: "successCriteria",
      label: "Success Criteria",
      type: "longText",
      placeholder: "How success will be measured",
      section: objectives,
    },
    {
      key: "stakeholders",
      label: "STAKEHOLDER ANALYSIS",
      type: "table",
      columns: [
        { key: "stakeholder", label: "Stakeholder", type: "text" },
        { key: "roleInterest", label: "Role/Interest", type: "text" },
        { key: "needs", label: "Needs/Expectations", type: "text" },
      ],
    },
    {
      key: "systemDescription",
      label: "System Description",
      type: "longText",
      required: true,
      placeholder: "What the system includes",
      section: boundary,
    },
    {
      key: "systemLimits",
      label: "System Limits",
      type: "longText",
      placeholder: "What is excluded",
      section: boundary,
    },
    {
      key: "operatingEnvironment",
      label: "Operating Environment",
      type: "longText",
      placeholder: "Where and how the system will function",
      section: boundary,
    },
    {
      key: "constraints",
      label: "CONSTRAINTS",
      type: "table",
      prefilledRows: [
        "Technical Constraints",
        "Economic Constraints",
        "Time Constraints",
        "Safety Constraints",
        "Legal Constraints",
        "Ergonomic Constraints",
        "Environmental Constraints",
      ],
      columns: [
        { key: "constraintType", label: "Constraint Type", type: "text" },
        { key: "details", label: "Details", type: "text" },
      ],
    },
    {
      key: "assumptions",
      label: "ASSUMPTIONS",
      type: "table",
      startsWithRow: true,
      columns: [
        { key: "sn", label: "SN", type: "text", numbered: true },
        { key: "assumption", label: "Assumption", type: "text" },
        { key: "impactIfWrong", label: "Impact if Wrong", type: "text" },
      ],
    },
    {
      key: "inputs",
      label: "Inputs",
      type: "longText",
      placeholder: "What goes into the system",
      section: inputOutput,
    },
    {
      key: "outputs",
      label: "Outputs",
      type: "longText",
      placeholder: "What the system must produce",
      section: inputOutput,
    },
    {
      key: "successMetrics",
      label: "INITIAL SUCCESS METRICS",
      type: "table",
      prefilledRows: ["Performance", "Efficiency", "Safety", "Cost"],
      columns: [
        { key: "metric", label: "Metric", type: "text" },
        { key: "targetValue", label: "Target Value", type: "text" },
        {
          key: "measurementMethod",
          label: "Measurement Method",
          type: "text",
        },
      ],
    },
    ...(
      [
        ["prepared", "Prepared By", "LE"],
        ["reviewed", "Reviewed By", "PM"],
        ["approved", "Approved By", "HE"],
      ] as const
    ).flatMap(([key, row, signer]) => [
      {
        key: `${key}Name`,
        label: `${row}: Name`,
        type: "select" as const,
        options: [],
        optionsFromPeople: projectPeople,
        required: true,
        section: approval,
        inRow: { row, column: "Name" },
      },
      {
        key: `${key}Signature`,
        label: `${row}: Signature/Approval`,
        type: "signature" as const,
        signedBy: [signer],
        section: approval,
        inRow: { row, column: "Signature/Approval" },
      },
      {
        key: `${key}Date`,
        label: `${row}: Date`,
        type: "date" as const,
        section: approval,
        inRow: { row, column: "Date" },
      },
    ]),
  ],
})
