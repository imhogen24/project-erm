import { defineTool } from "@imhogen/engine/tools/define-tool"

const references = "Reference documents"

// The operand types, as the sheet's note lists them: Material, Energy,
// Information and Living Thing, each by its letter.
export const operandTypes = ["M", "E", "I", "L"]

// Each letter in full, as the pick list shows it.
const operandNames = {
  M: "Material (M)",
  E: "Energy (E)",
  I: "Information (I)",
  L: "Living Thing (L)",
}

// The five operator groups, as the sheet heads them.
export const operatorGroups: [string, string][] = [
  ["humanSystem", "Human System"],
  ["technicalSystem", "Technical System"],
  ["environment", "Environment"],
  ["informationSystem", "Information System"],
  ["managementSystem", "Management System"],
]

const operandType = {
  key: "type",
  label: "Type",
  type: "select",
  required: true,
  options: operandTypes,
  optionNames: operandNames,
} as const

const operand = {
  key: "operand",
  label: "Operand",
  type: "text",
  required: true,
} as const

// The transformation process diagram, the first concept tool of Workbook 5,
// on Tier 1 only, opened once P2.2 locks. The LE names the operators,
// the transformation process and the operands going in and coming out, and
// the app draws the diagram from them as they are typed. The HE writes the
// Review Comments and approves it, which locks it, or sends it back.
export const p3a1 = defineTool({
  id: "P3a.1",
  name: "Transformation Process Diagram",
  workbook: "wb05",
  tier: 1,
  reviewFields: ["reviewComments"],
  fields: [
    {
      key: "operandTypes",
      label: "Types of operands",
      type: "instruction",
      content:
        "1. Material - M, 2. Energy - E, 3. Information - I, 4. Living Thing - L",
      pdfOnly: true,
    },
    {
      key: "operators",
      label: "Operators",
      type: "table",
      required: true,
      blankRowsIgnored: true,
      startsWithRow: 4,
      columns: operatorGroups.map(([key, label]) => ({
        key,
        label,
        type: "text" as const,
      })),
    },
    {
      key: "transformationProcess",
      label: "Transformation Process",
      type: "text",
      required: true,
      section: "P3.1 — Establish the Transformation Process",
    },
    {
      key: "inputOperands",
      label: "Input Operands",
      type: "table",
      required: true,
      blankRowsIgnored: true,
      startsWithRow: true,
      columns: [operand, operandType],
    },
    {
      key: "outputOperands",
      label: "Output Operands",
      type: "table",
      required: true,
      blankRowsIgnored: true,
      startsWithRow: true,
      // Beside the inputs, as the diagram reads: in on the left, out on the
      // right.
      beside: true,
      columns: [operand, operandType],
    },
    {
      key: "diagram",
      label: "Transformation Process Diagram",
      type: "diagram",
      kind: "transformation",
      from: {
        process: "transformationProcess",
        inputs: "inputOperands",
        outputs: "outputOperands",
        operators: "operators",
      },
    },
    {
      key: "notes",
      label: "Notes",
      type: "table",
      startsWithRow: true,
      columns: [
        { key: "sn", label: "SN", type: "text", numbered: true },
        { key: "noteTitle", label: "Note Title", type: "text" },
        { key: "noteDescription", label: "Note Description", type: "longText" },
      ],
    },
    {
      key: "reviewComments",
      label: "Review Comments",
      type: "longText",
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
