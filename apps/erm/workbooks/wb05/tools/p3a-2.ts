import { defineTool } from "@imhogen/engine/tools/define-tool"

const references = "Reference documents"

// The operator codes, P3a.1's five operator groups, as the sheet writes
// them: Human System, Technical System, Environment, Information System and
// Management System.
export const operatorCodes: [string, string][] = [
  ["HuS", "Human System"],
  ["TS", "Technical System"],
  ["Env", "Environment"],
  ["IS", "Information System"],
  ["MS", "Management System"],
]

// A stage picked by its SID alone, or "-" for none.
const stagePick = (key: string, label: string) => ({
  key,
  label,
  type: "select" as const,
  options: ["-"],
  optionsFromRows: { prefix: "" },
})

// The technical operations process, the second concept tool of Workbook 5,
// on Tier 1 only, opened once P3a.1 locks. The LE breaks the
// transformation into operation stages in order, each with its upstream and
// downstream stages, its operators, what is done, the principle behind it
// and its effect on the operands, and the app draws the flow from them as
// they are typed. The HE writes the Review Comments and approves it, which
// locks it, or sends it back.
export const p3a2 = defineTool({
  id: "P3a.2",
  name: "Technical Operations Process",
  workbook: "wb05",
  tier: 1,
  reviewFields: ["reviewComments"],
  fields: [
    {
      key: "operatorCodes",
      label: "Operators",
      type: "instruction",
      content: operatorCodes
        .map(([code, name], index) => `${index + 1}. ${name} - ${code}`)
        .join(", "),
      pdfOnly: true,
      section: "P3a — Establish the Transformation Process Diagram",
    },
    {
      key: "operations",
      label: "Operation stages",
      type: "table",
      required: true,
      startsWithRow: true,
      section: "P3.1.1 — Assumed Operations Process",
      columns: [
        { key: "sid", label: "SID", type: "text", numbered: true },
        { key: "stage", label: "Process Stage", type: "text", required: true },
        stagePick("upstream", "Upstream (SID)"),
        stagePick("downstream", "Downstream (SID)"),
        {
          key: "operators",
          label: "Operator(s)",
          type: "select",
          required: true,
          multiple: true,
          options: operatorCodes.map(([code]) => code),
          optionNames: Object.fromEntries(
            operatorCodes.map(([code, name]) => [code, `${name} (${code})`])
          ),
        },
        {
          key: "action",
          label: "Operator Action Description",
          type: "longText",
          required: true,
        },
        {
          key: "principles",
          label: "Technological Principles",
          type: "text",
          required: true,
        },
        {
          key: "effects",
          label: "Effects On operands",
          type: "longText",
          required: true,
        },
      ],
    },
    {
      key: "flow",
      label: "Operations flow",
      type: "diagram",
      kind: "operationsFlow",
      from: { stages: "operations" },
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
