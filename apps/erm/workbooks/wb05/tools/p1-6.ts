import { defineTool } from "@imhogen/engine/tools/define-tool"

import { sheetTable } from "./sheet-table"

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

// The master design specification, the sixth and last requirements tool
// of Workbook 5, on Tier 1 only, opened once P1.5 locks. The LE writes the
// specifications, numbered DS-001 to DS-026 under fixed categories, then
// any rows they add, each linked to the requirements of P1.3, P1.4 and
// P1.5 it comes from, and submits. The HE approves it, which locks it, or
// sends it back.
export const p16 = defineTool({
  id: "P1.6",
  name: "Master Design Specification",
  workbook: "wb05",
  tier: 1,
  fields: [
    {
      key: "specifications",
      label: "DESIGN SPECIFICATION TABLE",
      type: "table",
      required: true,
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
          label: "Source Requirement (P1.3/1.4/1.5)",
          type: "select",
          required: true,
          multiple: true,
          options: [],
          optionsFrom: [
            {
              tool: "P1.3",
              field: "requirements",
              column: "requirementId",
              describedBy: "statement",
            },
            {
              tool: "P1.4",
              field: "requirements",
              column: "requirementId",
              describedBy: "statement",
            },
            {
              tool: "P1.5",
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
    },
  ],
})
