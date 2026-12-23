import { INCOMING_INSPECTION } from "@/lib/incoming-inspection"
import { INVENTORY_LEDGER } from "@/lib/inventory-ledger"
import { YES, yesNo } from "@/lib/procurement-list"
import { defineTool } from "@imhogen/engine/tools/define-tool"

const metadata = "1.0 Ledger metadata"

const stock = "2.0 Allocated project stock"

const shortages = "3.0 Shortage & backorder tracking"

const handover = "4.0 Fabrication handover authorization"

// D7.7, Updated Inventory Ledger & Handover, Workbook 7 on both tiers, its
// last tool. It opens once every D7.2 category has a locked D7.6 delivery
// (the map's `everyRecordOf`), so every order is sent and has arrived at
// least once. 2.0 starts with the stock the deliveries passed and 3.0 with
// what is still owed (server/procurement/inventory-ledger.ts); the IO can
// change and add rows. The IO gives each item a bin, each shortage a date
// and an impact, answers 4.0 Yes, signs and submits. The LO approves,
// which locks it, shows the project handed to fabrication and tells the
// team, or sends it back.
export const d77 = defineTool({
  id: INVENTORY_LEDGER,
  name: "Updated Inventory Ledger & Handover",
  workbook: "wb07",
  tier: "both",
  submitNeeds: [
    { field: "ioSignature", message: "Sign the ledger before submitting" },
  ],
  submitWhen: [
    {
      field: "criticalInStock",
      is: YES,
      message: "Answer Yes once every critical path item is in stock",
    },
    {
      field: "withdrawalAuthorized",
      is: YES,
      message: "Answer Yes to let the Shop Floor Supervisor draw the stock",
    },
  ],
  announcesOnLock: {
    notifies: ["PM", "LE", "PO", "QA", "IO", "CR"],
    message:
      "Workbook 7 is closed: the project's stock is allocated and the project moves to fabrication",
  },
  fields: [
    {
      key: "inventoryOfficer",
      label: "Inventory Officer",
      type: "text",
      systemFilled: true,
      section: metadata,
    },
    {
      key: "allocationDate",
      label: "Allocation Date",
      type: "date",
      systemFilled: true,
      systemNote: "The day the ledger was started",
      section: metadata,
    },
    {
      key: "projectName",
      label: "Project / Client Name",
      type: "text",
      systemFilled: true,
      section: metadata,
    },
    {
      key: "stagingLocation",
      label: "Staging Location",
      type: "text",
      required: true,
      section: metadata,
    },
    {
      key: "currentPhase",
      label: "Current Project Phase",
      type: "text",
      systemFilled: true,
      systemNote: "Handover to Fabrication once the Logistics Officer approves",
      section: metadata,
    },
    {
      key: "inspections",
      label: "Reference Inspection",
      type: "table",
      rowsFrom: {
        tool: INCOMING_INSPECTION,
        records: true,
        field: "category",
        keyedBy: "waybillNumber",
      },
      section: metadata,
      columns: [
        {
          key: "category",
          label: "Category",
          type: "text",
          systemFilled: true,
        },
        {
          key: "waybillNumber",
          label: "Waybill #",
          type: "text",
          systemFilled: true,
        },
        {
          key: "dateReceived",
          label: "Date Received",
          type: "date",
          systemFilled: true,
        },
        { key: "report", label: "Inspection Report", type: "pdfPreview" },
      ],
    },
    {
      key: "stock",
      label: stock,
      type: "table",
      required: true,
      columns: [
        { key: "sn", label: "SN", type: "text", numbered: "2" },
        {
          key: "description",
          label: "Item Description",
          type: "text",
          required: true,
        },
        { key: "partNumber", label: "Part Number", type: "text" },
        {
          key: "qtyAllocated",
          label: "Qty Allocated",
          type: "number",
          required: true,
          positive: true,
        },
        { key: "unit", label: "Unit of Measure", type: "text" },
        {
          key: "binRef",
          label: "Bin/Storage Ref",
          type: "text",
          required: true,
        },
        {
          key: "notes",
          label: "Notes (Serial #s, Batch #s)",
          type: "text",
        },
      ],
    },
    {
      key: "shortages",
      label: shortages,
      type: "table",
      columns: [
        { key: "sn", label: "SN", type: "text", numbered: "3" },
        {
          key: "description",
          label: "Item Description",
          type: "text",
          required: true,
        },
        { key: "partNumber", label: "Part Number", type: "text" },
        {
          key: "qtyMissing",
          label: "Qty Missing",
          type: "number",
          required: true,
          positive: true,
        },
        {
          key: "expectedDate",
          label: "Exp. Delivery Date",
          type: "date",
          required: true,
        },
        {
          key: "impact",
          label: "Impact on Fabrication Start",
          type: "text",
          required: true,
        },
      ],
    },
    {
      key: "criticalInStock",
      label:
        'Are all "Critical Path" items currently in stock and secured in the project staging area?',
      type: "select",
      options: yesNo,
      required: true,
      section: handover,
    },
    {
      key: "withdrawalAuthorized",
      label:
        "Is the Shop Floor Supervisor authorized to withdraw these materials for Phase 8?",
      type: "select",
      options: yesNo,
      required: true,
      section: handover,
    },
    {
      key: "ioSignature",
      label: "Inventory Officer Signature",
      type: "signature",
      signedBy: ["IO"],
      signWhen: [
        {
          field: "criticalInStock",
          is: YES,
          message: "Answer Yes once every critical path item is in stock",
        },
        {
          field: "withdrawalAuthorized",
          is: YES,
          message: "Answer Yes to let the Shop Floor Supervisor draw the stock",
        },
      ],
      section: handover,
    },
    {
      key: "signedDate",
      label: "Date",
      type: "date",
      systemFilled: true,
      systemNote: "Filled in when the Inventory Officer signs",
      section: handover,
    },
  ],
})
