import { ACCEPTANCE_FORM } from "@/lib/acceptance-form"
import { BILL_OF_MATERIALS, YES, units, yesNo } from "@/lib/bill-of-materials"
import { defineTool, type ToolInput } from "@imhogen/engine/tools/define-tool"

type Field = ToolInput["fields"][number]

const metadata = "1.0 BOM metadata"

const handover = "4.0 Engineering handover"

const quantity = {
  key: "quantity",
  label: "Quantity Required",
  type: "number",
  required: true,
  positive: true,
} as const

const unit = {
  key: "unit",
  label: "Unit of Measure (UOM)",
  type: "select",
  required: true,
  options: units,
} as const

const notes = {
  key: "notes",
  label: "Notes for Procurement",
  type: "longText",
} as const

// One of 2.0 and 3.0: a table that grows from one empty row, numbered from
// `from` (2.1, 2.2… or 3.1, 3.2…), each row named by its SN.
function partsTable(
  key: string,
  label: string,
  from: string,
  row: string,
  middle: readonly [MiddleColumn, MiddleColumn]
): Field {
  return {
    key,
    label,
    type: "table",
    startsWithRow: true,
    confirmRemove: true,
    rowName: { column: "sn", fallback: row },
    columns: [
      { key: "sn", label: "SN", type: "text", numbered: from },
      {
        key: "partNumber",
        label: "Part Number",
        type: "text",
        required: true,
        unique: true,
      },
      {
        key: "description",
        label: "Part Description",
        type: "text",
        required: true,
      },
      ...middle,
      quantity,
      unit,
      notes,
    ],
  }
}

type MiddleColumn = { key: string; label: string; type: "text" }

// D7.1, Final CAD Bill of Materials, Workbook 7 on both tiers, its first
// tool: it opens once D6.11 locks on Tier 1, or T3.D4.8a on Tier 3. The AE
// lists the raw materials and the bought-in parts, each with a part number
// unique across both tables, answers 4.0 Yes and submits, which tells the
// LE. The LE approves by signing, which locks D7.1 and opens D7.2, or sends
// it back to the AE with a reason.
export const d71 = defineTool({
  id: BILL_OF_MATERIALS,
  name: "Final CAD Bill of Materials",
  workbook: "wb07",
  tier: "both",
  signInTurn: { order: ["leSignature"], approves: "leSignature" },
  uniqueAcross: [
    { tables: ["rawMaterials", "components"], column: "partNumber" },
  ],
  submitWhen: [
    {
      field: "bomSynced",
      is: YES,
      message: "Answer Yes once the BOM matches the locked D6.10 design",
    },
  ],
  fields: [
    {
      key: "extractedBy",
      label: "Extracted By (Lead CAD Engineer)",
      type: "text",
      systemFilled: true,
      section: metadata,
    },
    {
      key: "extractionDate",
      label: "Extraction Date",
      type: "date",
      systemFilled: true,
      section: metadata,
    },
    {
      key: "cadLock",
      label: "Reference CAD Lock",
      type: "pdfPreview",
      source: { tool: ACCEPTANCE_FORM },
      section: metadata,
    },
    {
      key: "projectClient",
      label: "Project / Client Name",
      type: "text",
      systemFilled: true,
      section: metadata,
    },
    partsTable("rawMaterials", "2.0 Raw materials", "2", "Raw material", [
      {
        key: "specification",
        label: "Material Specification",
        type: "text",
      },
      { key: "dimensions", label: "Dimensions / Sizing", type: "text" },
    ]),
    partsTable(
      "components",
      "3.0 Off-the-shelf (COTS) components",
      "3",
      "Component",
      [
        {
          key: "manufacturer",
          label: "Manufacturer / Brand Pref.",
          type: "text",
        },
        {
          key: "technicalSpecs",
          label: "Technical Specifications",
          type: "text",
        },
      ]
    ),
    {
      key: "bomSynced",
      label: "Is this BOM perfectly synced with the final D6.10 locked design?",
      type: "select",
      options: yesNo,
      required: true,
      section: handover,
    },
    {
      key: "leSignature",
      label: "Lead Engineer Signature",
      type: "signature",
      signedBy: ["LE"],
      section: handover,
    },
    {
      key: "signedDate",
      label: "Date",
      type: "date",
      systemFilled: true,
      systemNote: "Filled in when the Lead Engineer signs",
      section: handover,
    },
  ],
})
