import { defineTool } from "@/server/tools/define-tool"

import { sheetTable } from "./sheet-table"

const references = "Reference documents"

// A requirement written as "N/A", for a constraint that does not apply, does
// without its source, class, life phase and priority.
const unlessNotApplicable = {
  requiredUnless: { column: "statement", is: "N/A" },
} as const

// The categories and the sub-contexts the table always starts with, one row
// each, as the sheet lists them.
export const constraintContexts: [string, string[]][] = [
  [
    "Environmental",
    [
      "Physical Environment",
      "Climate Conditions",
      "Operating Terrain",
      "Energy Use Constraints",
      "Cultural Acceptance",
    ],
  ],
  ["Regulatory", ["Safety Compliance", "Industry Standards"]],
  ["Legal", ["Local Laws & Policies"]],
  ["Social", ["Cultural Acceptance"]],
  ["Economic", ["Market Constraints"]],
  ["Supply Chain", ["Material Availability"]],
]

// The environmental and regulatory requirements, the fifth tool of Workbook
// 5, on Tier 1 only, opened once CATK1.4 locks. The table starts on one row
// per category and sub-context, numbered ER-001 to ER-011, whose category
// and sub-context never change; the LE adds rows after them, picking the
// category and typing the sub-context. The LE submits once every row has a
// statement and a tolerance, and every row not written as "N/A" its source,
// class, life phase and priority. The HE approves it, which locks it, or
// sends it back.
export const catk15 = defineTool({
  id: "CATK1.5",
  name: "Environmental & Regulatory Requirements",
  workbook: "wb05",
  tier: 1,
  fields: [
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
      key: "requirements",
      label: "ENVIRONMENT & REGULATORY REQUIREMENTS TABLE",
      type: "table",
      required: true,
      fixedRows: constraintContexts.flatMap(([category, subContexts]) =>
        subContexts.map((subContext) => ({ category, subContext }))
      ),
      columns: [
        {
          key: "requirementId",
          label: "Requirement ID",
          type: "text",
          numbered: { prefix: "ER-", digits: 3 },
        },
        {
          key: "category",
          label: "Category",
          type: "select",
          required: true,
          options: constraintContexts.map(([category]) => category),
        },
        {
          key: "subContext",
          label: "Sub-Context",
          type: "text",
          required: true,
        },
        {
          key: "statement",
          label: "Requirement Statement",
          type: "longText",
          required: true,
        },
        {
          key: "tolerance",
          label: "Tolerance/Target",
          type: "text",
          required: true,
        },
        {
          key: "source",
          label: "Source (Law/Standard/Condition)",
          type: "text",
          ...unlessNotApplicable,
        },
        {
          key: "propertyClass",
          label: "Class of Properties",
          type: "select",
          ...unlessNotApplicable,
          options: [
            "Environmental",
            "Safety",
            "Political",
            "Cultural",
            "Economic",
            "Manufacturability",
            "Reliability",
          ],
        },
        {
          key: "lifePhase",
          label: "Ref. Life Phase",
          type: "select",
          ...unlessNotApplicable,
          options: [],
          optionsFrom: {
            tool: "CATK1.3",
            field: "requirements",
            column: "lifePhase",
          },
        },
        {
          key: "priority",
          label: "Priority (F/S/W)",
          type: "select",
          ...unlessNotApplicable,
          options: ["F", "S", "W"],
        },
      ],
    },
    sheetTable(
      "categoryGuide",
      "CATEGORY GUIDE",
      [
        ["category", "Category"],
        ["description", "Description"],
      ],
      [
        ["Environmental", "Physical and natural environment conditions"],
        ["Regulatory", "Standards and compliance requirements"],
        ["Legal", "Laws and regulatory frameworks"],
        ["Social", "Cultural and user behavior considerations"],
        ["Economic", "Cost and market-related constraints"],
        ["Supply Chain", "Availability and sourcing constraints"],
      ]
    ),
    sheetTable(
      "classGuide",
      "CLASS OF PROPERTIES GUIDE",
      [
        ["propertyClass", "Class"],
        ["description", "Description"],
      ],
      [
        ["Environmental", "Environmental interaction and impact"],
        ["Safety", "Risk and hazard prevention"],
        ["Political", "Regulatory and governance factors"],
        ["Cultural", "User acceptance and social fit"],
        ["Economic", "Cost and financial implications"],
        ["Manufacturability", "Production feasibility constraints"],
        ["Reliability", "System durability and dependability"],
      ],
      true
    ),
    sheetTable(
      "controlCheckpoints",
      "CONTROL CHECKPOINTS",
      [
        ["controlPoint", "Control Point"],
        ["requirement", "Requirement"],
        ["responsible", "Responsible"],
      ],
      [
        [
          "Completeness",
          "All relevant external constraints identified",
          "Engineer",
        ],
        ["Accuracy", "Must reference real standards/laws", "Reviewer"],
        ["Traceability", "Must link to CATK1.3 and CATK1.4", "Design Lead"],
        [
          "Compliance",
          "Must be validated before design proceeds",
          "Technical Lead",
        ],
        ["Approval", "Must be approved before CATK1.6", "Program Lead"],
      ]
    ),
  ],
})
