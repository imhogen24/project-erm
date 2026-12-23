import { defineTool } from "@imhogen/engine/tools/define-tool"

// The complete function structure, the first tool of the P3b folder of
// Workbook 5, on Tier 1 only, opened once P3a.3 locks. The LE lists every
// function the technical system performs, such as "Convert Electrical
// Energy": its parameter, unit and quantity, the stages of P3a.2 it serves,
// the operator that carries it out and how, and any evoked function it
// brings with it. The first word of each function name, its action word,
// shows in bold; the LE types plain text. The HE writes the Review Comments
// and approves it, which locks it, or sends it back.
export const p3b1 = defineTool({
  id: "P3b.1",
  name: "Complete Function Structure",
  workbook: "wb05",
  tier: 1,
  reviewFields: ["reviewComments"],
  fields: [
    {
      key: "functions",
      label: "Functions",
      type: "table",
      required: true,
      startsWithRow: true,
      section: "P3.2 — Work out the complete function structure of the TS(s)",
      columns: [
        { key: "fid", label: "FID", type: "text", numbered: true },
        {
          key: "name",
          label: "Function Name",
          type: "text",
          required: true,
          emphasis: "firstWord",
        },
        {
          key: "parameters",
          label: "Parameters",
          type: "text",
          required: true,
        },
        { key: "units", label: "Units", type: "text", required: true },
        {
          key: "quantities",
          label: "Quantities",
          type: "text",
          required: true,
        },
        {
          key: "linkedSid",
          label: "Linked SID",
          type: "select",
          required: true,
          multiple: true,
          options: [],
          optionsFrom: [
            {
              tool: "P3a.2",
              field: "operations",
              column: "sid",
              describedBy: "stage",
              prefix: "S",
            },
          ],
        },
        {
          key: "operators",
          label: "Operators",
          type: "text",
          required: true,
        },
        {
          key: "operatorsDescription",
          label: "Operators Description",
          type: "longText",
          required: true,
        },
        {
          key: "evokedFunction",
          label: "Evoked Functions",
          type: "text",
          requiredWith: "evokedDescription",
        },
        {
          key: "evokedDescription",
          label: "Evoked Function Description",
          type: "longText",
          requiredWith: "evokedFunction",
        },
      ],
    },
    {
      key: "reviewComments",
      label: "Review Comments",
      type: "longText",
    },
  ],
})
