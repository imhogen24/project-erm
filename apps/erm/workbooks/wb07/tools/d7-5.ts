import { PROCUREMENT_LIST, YES, yesNo } from "@/lib/procurement-list"
import { PURCHASE_ORDER, PURCHASE_ORDER_SEQUENCE } from "@/lib/purchase-order"
import { VENDOR_SELECTION } from "@/lib/vendor-selection"
import { defineTool } from "@imhogen/engine/tools/define-tool"

const metadata = "1.0 PO metadata"

const totals = "Order totals"

const instructions = "3.0 Payment & delivery instructions"

const authorization = "4.0 Internal authorization & dispatch"

// D7.5, Approved Purchase Order, Workbook 7 on both tiers. It holds one
// order per D7.2 buying category, which the app starts, numbered, when the
// category's D7.4 comparison locks (`startsOnLock`): the selected vendor's
// name, its RFQ's delivery location and items, and the payment terms it
// quoted (server/procurement/purchase-order.ts). Nobody raises one. The PO
// prices each line and gives the delivery date, then submits, which is
// refused while the Grand Total is over the vendor's D7.4 quote. The FO
// answers 4.0 Yes and signs, which approves it, or sends it back. The PO
// then sends its PDF to the vendor and signs the dispatch question, which
// records the dispatch time and locks it.
export const d75 = defineTool({
  id: PURCHASE_ORDER,
  name: "Approved Purchase Order",
  workbook: "wb07",
  tier: "both",
  signInTurn: {
    order: ["foSignature", "dispatchSignature"],
    approves: "foSignature",
  },
  reviewFields: ["fundsReleased"],
  reviewWhen: [
    {
      field: "fundsReleased",
      is: YES,
      message: "Answer Yes once the funds for this order are released",
    },
  ],
  manyRecords: {
    noun: "order",
    field: "category",
    from: { tool: PROCUREMENT_LIST, field: "categories", column: "category" },
    listed: ["poNumber", "vendorName", "grandTotal"],
    onePerRow: true,
    needsLocked: VENDOR_SELECTION,
    startsOnLock: true,
  },
  fields: [
    {
      key: "category",
      label: "Category",
      type: "text",
      systemFilled: true,
      hidden: true,
    },
    {
      key: "poNumber",
      label: "PO Number",
      type: "text",
      systemFilled: true,
      issuedFrom: PURCHASE_ORDER_SEQUENCE,
      section: metadata,
    },
    {
      key: "dateIssued",
      label: "Date Issued",
      type: "date",
      systemFilled: true,
      systemNote: "Filled in when the Finance Officer signs",
      section: metadata,
    },
    {
      key: "issuedBy",
      label: "Issued By",
      type: "text",
      systemFilled: true,
      section: metadata,
    },
    {
      key: "expectedDelivery",
      label: "Expected Delivery Date",
      type: "date",
      required: true,
      section: metadata,
    },
    {
      key: "vendorName",
      label: "Vendor Name",
      type: "text",
      required: true,
      section: metadata,
    },
    {
      key: "deliveryAddress",
      label: "Delivery Address",
      type: "text",
      required: true,
      section: metadata,
    },
    {
      key: "lines",
      label: "2.0 Authorized order line items",
      type: "table",
      required: true,
      confirmRemove: true,
      blankRowsIgnored: true,
      rowName: { column: "sn", fallback: "Item" },
      columns: [
        { key: "sn", label: "SN", type: "text", numbered: "2" },
        {
          key: "description",
          label: "Item Description & Specifications",
          type: "text",
          required: true,
        },
        { key: "partNumber", label: "Part Number (Internal)", type: "text" },
        {
          key: "quantity",
          label: "Quantity",
          type: "number",
          required: true,
          positive: true,
        },
        { key: "uom", label: "UOM", type: "text" },
        {
          key: "unitPrice",
          label: "Unit Price (GHS)",
          type: "currency",
          required: true,
          positive: true,
        },
        {
          key: "totalPrice",
          label: "Total Price (GHS)",
          type: "currency",
          systemFilled: true,
          computed: { times: "quantity", by: "unitPrice", currency: "GHS" },
        },
      ],
    },
    {
      key: "subtotal",
      label: "Subtotal",
      type: "text",
      systemFilled: true,
      section: totals,
    },
    {
      key: "vat",
      label: "VAT/Tax",
      type: "currency",
      section: totals,
    },
    {
      key: "grandTotal",
      label: "Grand Total",
      type: "text",
      systemFilled: true,
      section: totals,
    },
    {
      key: "approvedQuote",
      label: "Approved quote (D7.4)",
      type: "text",
      systemFilled: true,
      section: totals,
    },
    {
      key: "overQuote",
      label: "Over the approved quote by",
      type: "text",
      systemFilled: true,
      warns: true,
      systemNote: "Within the approved quote",
      section: totals,
    },
    {
      key: "paymentTerms",
      label: "Approved Payment Terms",
      type: "text",
      section: instructions,
    },
    {
      key: "specialInstructions",
      label: "Special Instructions",
      type: "longText",
      section: instructions,
    },
    {
      key: "fundsReleased",
      label: "Has Finance approved the release of funds for this PO?",
      type: "select",
      options: yesNo,
      required: true,
      section: authorization,
    },
    {
      key: "foSignature",
      label: "Finance Signature",
      type: "signature",
      signedBy: ["FO"],
      section: authorization,
    },
    {
      key: "dispatchSignature",
      label: "Has the PO been emailed to the vendor as a locked PDF?",
      type: "signature",
      signedBy: ["PO"],
      section: authorization,
    },
    {
      key: "dispatchTime",
      label: "Dispatch Time",
      type: "text",
      systemFilled: true,
      systemNote: "Filled in when the Procurement Officer confirms it was sent",
      section: authorization,
    },
  ],
})
