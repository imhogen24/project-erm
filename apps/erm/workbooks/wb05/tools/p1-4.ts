import { defineTool } from "@imhogen/engine/tools/define-tool"

import { sheetTable } from "./sheet-table"

const references = "Reference documents"

// A requirement written as "N/A", for a category that does not apply, such
// as Living Thing for a machine, does without its type, class, life phase
// and priority.
const unlessNotApplicable = {
  requiredUnless: { column: "statement", is: "N/A" },
} as const

// The system elements and the categories the table always starts with, one
// row each, as the sheet lists them.
export const systemCategories: [string, string[]][] = [
  ["Input", ["Material", "Energy", "Information", "Living Thing"]],
  ["Output", ["Material", "Energy", "Information", "Living Thing"]],
  [
    "Operator",
    [
      "Human System",
      "Technical System",
      "Information System",
      "Management System",
      "Environment (Active/Reactive)",
    ],
  ],
  [
    "Process/System",
    [
      "Technical Process (Functional&Performance)",
      "Technical System (Physical&Engineering)",
      "Production & Business",
      "External Context",
    ],
  ],
]

// The Class of Properties list, shared with other tools that classify by
// property (P5a.2 extends it with Maintainability).
export const propertyClassOptions = [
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
] as const

// The F/S/W priority scale, shared with other tools that rate priority.
export const priorityOptions = ["F", "S", "W"] as const

// The system-based requirements, the fourth tool of Workbook 5, on
// Tier 1 only, opened once P1.3 locks. The table starts on one row per
// system element and category, numbered SR-001 to SR-017, whose element and
// category never change; the LE adds rows after them, picking the element
// and typing the category. The LE submits once every row has a statement
// and a tolerance, and every row not written as "N/A" its type, class, life
// phase and priority. The HE approves it, which locks it, or sends it back.
export const p14 = defineTool({
  id: "P1.4",
  name: "System-Based Requirements",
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
      label: "SYSTEM-BASED REQUIREMENTS TABLE",
      type: "table",
      required: true,
      fixedRows: systemCategories.flatMap(([systemElement, categories]) =>
        categories.map((category) => ({ systemElement, category }))
      ),
      columns: [
        {
          key: "requirementId",
          label: "Requirement ID",
          type: "text",
          numbered: { prefix: "SR-", digits: 3 },
        },
        {
          key: "systemElement",
          label: "System Element",
          type: "select",
          required: true,
          options: systemCategories.map(([element]) => element),
        },
        { key: "category", label: "Category", type: "text", required: true },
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
          key: "requirementType",
          label: "Type",
          type: "select",
          ...unlessNotApplicable,
          options: [
            "Actors",
            "Functional & Performance",
            "Physical & Engineering",
            "Human & Safety",
            "Production & Business",
            "External Context",
          ],
        },
        {
          key: "propertyClass",
          label: "Class of Properties",
          type: "select",
          ...unlessNotApplicable,
          options: [...propertyClassOptions],
        },
        {
          key: "lifePhase",
          label: "Ref. Life Phase (P1.3)",
          type: "select",
          ...unlessNotApplicable,
          options: [],
          optionsFrom: {
            tool: "P1.3",
            field: "requirements",
            column: "lifePhase",
          },
        },
        {
          key: "priority",
          label: "Priority (F/S/W)",
          type: "select",
          ...unlessNotApplicable,
          options: [...priorityOptions],
        },
      ],
    },
    sheetTable(
      "classGuide",
      "CLASS OF PROPERTIES GUIDE",
      [
        ["propertyClass", "Class"],
        ["description", "Description"],
      ],
      [
        ["Functional", "What the system does"],
        ["Performance", "How well the system performs"],
        ["Energy", "Energy input/output and efficiency"],
        ["Material", "Material properties and selection"],
        ["Geometry", "Shape and dimensions"],
        ["Structural", "Strength and load-bearing capacity"],
        ["Ergonomic", "Human interaction and usability"],
        ["Economic", "Cost and financial considerations"],
        ["Environmental", "Environmental impact and conditions"],
        ["Political", "Regulatory and policy constraints"],
        ["Cultural", "User behavior and cultural fit"],
        ["Safety", "Risk and hazard prevention"],
        ["Manufacturability", "Ease of production"],
        ["Reliability", "Consistency and durability"],
        ["Information", "Data and communication requirements"],
      ]
    ),
    sheetTable(
      "typeGuide",
      "TYPE GUIDE",
      [
        ["type", "Type"],
        ["description", "Description"],
      ],
      [
        ["Actors", "System participants (human, technical, environment, etc.)"],
        [
          "Functional&Performance",
          "System functions and performance expectations",
        ],
        ["Physical&Engineering", "Engineering properties and behavior"],
        ["Human&Safety", "Human interaction and safety requirements"],
        [
          "Production & Business",
          "Manufacturing, cost and supply chain considerations",
        ],
        ["External Context", "Political, cultural, and external influences"],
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
          "All system elements must be covered (Input/Process/Operator/Output)",
          "Engineer",
        ],
        ["Clarity", "All requirements must be measurable", "Reviewer"],
        ["Traceability", "All must link to P1.3", "Design Lead"],
        [
          "Balance",
          "System must not over-focus on one element",
          "Technical Lead",
        ],
        ["Approval", "Must be approved before P1.5", "Program Lead"],
      ]
    ),
  ],
})
