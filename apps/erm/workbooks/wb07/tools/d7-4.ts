import { PROCUREMENT_LIST, YES, yesNo } from "@/lib/procurement-list"
import { REQUEST_FOR_QUOTATION } from "@/lib/request-for-quotation"
import { VENDOR_SELECTION } from "@/lib/vendor-selection"
import { defineTool } from "@imhogen/engine/tools/define-tool"

const metadata = "1.0 Analysis metadata"

const quoteCheck = "Quote check"

const award = "3.0 Award justification"

const routing = "4.0 Approval routing"

// D7.4, Vendor Selection Matrix, Workbook 7 on both tiers, opened once D7.3
// has a locked RFQ. It holds one record per D7.2 buying category, raised for
// a category with a locked RFQ and no comparison yet. 2.0 has one row per
// locked RFQ of the category, named by its number and vendor, with that
// RFQ's PDF; the PO types each vendor's quote. The PO picks a vendor, says
// why and answers 4.0 Yes, then submits, which is refused while a total
// over GHS 5,000 has fewer than three priced vendors
// (server/procurement/vendor-selection.ts). The HE signs, which locks it,
// or sends it back.
export const d74 = defineTool({
  id: VENDOR_SELECTION,
  name: "Vendor Selection Matrix",
  workbook: "wb07",
  tier: "both",
  signInTurn: { order: ["heSignature"], approves: "heSignature" },
  manyRecords: {
    noun: "comparison",
    field: "category",
    from: { tool: PROCUREMENT_LIST, field: "categories", column: "category" },
    listed: ["targetItem", "selectedVendor"],
    onePerRow: true,
    needsLocked: REQUEST_FOR_QUOTATION,
  },
  submitWhen: [
    {
      field: "readyForOrder",
      is: YES,
      message:
        "Answer Yes once the selection is justified and ready for the purchase order",
    },
  ],
  fields: [
    {
      key: "category",
      label: "Category",
      type: "text",
      systemFilled: true,
      hidden: true,
    },
    {
      key: "procurementOfficer",
      label: "Procurement Officer",
      type: "text",
      systemFilled: true,
      section: metadata,
    },
    {
      key: "analysisDate",
      label: "Analysis Date",
      type: "date",
      systemFilled: true,
      section: metadata,
    },
    {
      key: "targetItem",
      label: "Target Item / Category",
      type: "text",
      required: true,
      section: metadata,
    },
    {
      key: "vendors",
      label: "2.0 Vendor comparison",
      type: "table",
      required: true,
      rowName: { column: "vendorName", fallback: "Vendor" },
      rowsFrom: {
        tool: REQUEST_FOR_QUOTATION,
        records: true,
        field: "category",
        keyedBy: "rfqNumber",
      },
      columns: [
        {
          key: "rfqNumber",
          label: "RFQ Number",
          type: "text",
          systemFilled: true,
        },
        {
          key: "vendorName",
          label: "Vendor",
          type: "text",
          systemFilled: true,
        },
        { key: "rfq", label: "Reference RFQ", type: "pdfPreview" },
        {
          key: "totalPrice",
          label: "Total Quoted Price (GHS)",
          type: "currency",
          required: true,
        },
        {
          key: "leadTime",
          label: "Quoted Lead Time (Days)",
          type: "number",
          required: true,
          positive: true,
        },
        { key: "paymentTerms", label: "Payment Terms", type: "text" },
        {
          key: "warranty",
          label: "Warranty / Support Offered",
          type: "text",
        },
        {
          key: "performance",
          label: "Previous Performance Score (1-10)",
          type: "text",
        },
        {
          key: "selected",
          label: "Selected",
          type: "text",
          systemFilled: true,
        },
      ],
    },
    {
      key: "quotesNeeded",
      label: "Quotes still needed",
      type: "text",
      systemFilled: true,
      warns: true,
      systemNote: "None",
      section: quoteCheck,
    },
    {
      key: "selectedVendor",
      label: "Selected Vendor",
      type: "select",
      options: [],
      optionsFromPeople: {
        from: "column",
        field: "vendors",
        column: "vendorName",
      },
      required: true,
      section: award,
    },
    {
      key: "justification",
      label: "Justification for Selection",
      type: "longText",
      required: true,
      section: award,
    },
    {
      key: "readyForOrder",
      label:
        "Is the selection fully justified and ready for Purchase Order (D7.5) generation?",
      type: "select",
      options: yesNo,
      required: true,
      section: routing,
    },
    {
      key: "heSignature",
      label: "Signature",
      type: "signature",
      signedBy: ["HE"],
      section: routing,
    },
    {
      key: "signedDate",
      label: "Date",
      type: "date",
      systemFilled: true,
      systemNote: "Filled in when the Head of Engineering signs",
      section: routing,
    },
  ],
})
