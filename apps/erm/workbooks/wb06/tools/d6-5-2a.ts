import { defineTool } from "@imhogen/engine/tools/define-tool"

// D6.5.2a, Standard Component Data, Workbook 6 Tier 1, in the Drafting
// folder. It opens once D6.5.1 locks. The Lead Engineer lists the bought-in
// standard parts the design uses, bolts, bearings, tyres, each with a
// picture and whether a CAD model of it exists. Nobody approves it: the
// LE's submit locks it and opens D6.5.2.
export const d652a = defineTool({
  id: "D6.5.2a",
  name: "Standard Component Data",
  workbook: "wb06",
  tier: 1,
  locksOnSubmit: true,
  fields: [
    {
      key: "components",
      label: "Standard components",
      type: "table",
      required: true,
      startsWithRow: true,
      confirmRemove: true,
      rowName: { column: "itemId", fallback: "Item ID" },
      section: "1.0 Standard component data",
      columns: [
        {
          key: "itemId",
          label: "Item ID",
          type: "text",
          numbered: { suffix: ".0" },
        },
        {
          key: "category",
          label: "Category",
          type: "text",
          required: true,
        },
        { key: "subcategory", label: "Subcategory", type: "text" },
        {
          key: "partName",
          label: "Part Name",
          type: "text",
          required: true,
        },
        {
          key: "specification",
          label: "Typical Specification",
          type: "text",
        },
        { key: "sizes", label: "Sizes/Options", type: "text" },
        { key: "image", label: "Image", type: "fileLink", picture: true },
        {
          key: "modelAvailable",
          label: "Model Available",
          type: "select",
          required: true,
          options: ["Yes", "No"],
        },
        { key: "notes", label: "Notes", type: "longText" },
      ],
    },
  ],
})
