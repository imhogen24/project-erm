import { defineTool } from "@imhogen/engine/tools/define-tool"

// P5a.1, Constructional Requirements, Workbook 5 Tier 1. It opens once
// P4.5b locks. The Lead Engineer lists the requirements the physical
// build must meet, each linked to the functions from the locked P3b.1.
// The Name starts as the first picked function's name until the LE types
// their own. The HE writes Review Notes and approves it, which locks it,
// or sends it back.
export const p5a1 = defineTool({
  id: "P5a.1",
  name: "Constructional Requirements",
  workbook: "wb05",
  tier: 1,
  reviewFields: ["reviewNotes"],
  fields: [
    {
      key: "requirements",
      label: "Requirements",
      type: "table",
      required: true,
      startsWithRow: true,
      section:
        "P5.1.1 — Establish and analyze the requirements for the constructional structure and constructional parts",
      columns: [
        { key: "rqn", label: "RQN", type: "text", numbered: true },
        {
          key: "constructionalGroup",
          label: "Constructional Group/Part",
          type: "text",
          required: true,
        },
        {
          key: "requirement",
          label: "Requirement",
          type: "longText",
          required: true,
        },
        {
          key: "relatedFunctions",
          label: "Related Function group",
          type: "select",
          required: true,
          multiple: true,
          options: [],
          optionsFrom: [
            {
              tool: "P3b.1",
              field: "functions",
              column: "fid",
              describedBy: "name",
              prefix: "FID",
            },
          ],
        },
        {
          key: "name",
          label: "Name",
          type: "text",
          required: true,
          startsFrom: { column: "relatedFunctions", take: "firstName" },
        },
      ],
    },
    {
      key: "reviewNotes",
      label: "Review Notes",
      type: "longText",
    },
  ],
})
