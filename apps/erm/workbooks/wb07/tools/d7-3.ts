import { BILL_OF_MATERIALS } from "@/lib/bill-of-materials"
import { PROCUREMENT_LIST, yesNo } from "@/lib/procurement-list"
import { REQUEST_FOR_QUOTATION } from "@/lib/request-for-quotation"
import { defineTool } from "@imhogen/engine/tools/define-tool"

const metadata = "1.0 RFQ metadata"

const vendor = "2.0 Vendor information"

const dispatch = "5.0 Dispatch tracking"

const forVendor = "Left blank for the vendor"

// A D7.1 part, by its part number and description, from either table.
const part = (field: string) => ({
  tool: BILL_OF_MATERIALS,
  field,
  column: "partNumber",
  describedBy: "description",
})

// D7.3, Request for Quotation, Workbook 7 on both tiers, opened when D7.2
// locks. It holds many records: the PO raises one RFQ per vendor for a
// D7.2 buying category, usually three, picking the category when it is
// raised, and it gets the next RFQ number then. The PO names the vendor
// and the dates, and lists the items to price, each picked from D7.1's
// parts, which starts its description, quantity and unit; the price and
// lead time columns stay blank for the vendor to fill in on the PDF. The
// standard terms start as the sheet's four. The PO signs once the vendor,
// the dates and an item are in, which locks the RFQ; the PO then sends its
// PDF to the vendor. Nobody approves it.
export const d73 = defineTool({
  id: REQUEST_FOR_QUOTATION,
  name: "Request for Quotation",
  workbook: "wb07",
  tier: "both",
  withoutSubmit: true,
  signInTurn: { order: ["poSignature"], from: "rfqNumber", checked: true },
  manyRecords: {
    noun: "RFQ",
    field: "category",
    from: { tool: PROCUREMENT_LIST, field: "categories", column: "category" },
    listed: ["rfqNumber", "vendorName"],
  },
  fields: [
    {
      key: "category",
      label: "Category",
      type: "text",
      systemFilled: true,
      section: metadata,
    },
    {
      key: "rfqNumber",
      label: "RFQ Number",
      type: "text",
      systemFilled: true,
      issuedFrom: "rfq",
      section: metadata,
    },
    {
      key: "dateIssued",
      label: "Date Issued",
      type: "date",
      systemFilled: true,
      systemNote: "Filled in when the Procurement Officer signs",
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
      key: "quoteDeadline",
      label: "Quote Submission Deadline",
      type: "date",
      required: true,
      section: metadata,
    },
    {
      key: "deliveryLocation",
      label: "Target Delivery Location",
      type: "text",
      section: metadata,
    },
    {
      key: "requiredDate",
      label: "Required Delivery Date",
      type: "date",
      required: true,
      section: metadata,
    },
    {
      key: "vendorName",
      label: "Vendor Name",
      type: "text",
      required: true,
      section: vendor,
    },
    {
      key: "contactPerson",
      label: "Contact Person",
      type: "text",
      section: vendor,
    },
    {
      key: "vendorAddress",
      label: "Vendor Address",
      type: "text",
      section: vendor,
    },
    {
      key: "contactNumber",
      label: "Contact Number",
      type: "text",
      section: vendor,
    },
    {
      key: "items",
      label: "3.0 Item specifications (To be priced by vendor)",
      type: "table",
      required: true,
      startsWithRow: true,
      confirmRemove: true,
      blankRowsIgnored: true,
      rowName: { column: "sn", fallback: "Item" },
      columns: [
        { key: "sn", label: "SN", type: "text", numbered: "3" },
        {
          key: "part",
          label: "D7.1 Part",
          type: "select",
          options: [],
          optionsFrom: [part("rawMaterials"), part("components")],
        },
        {
          key: "description",
          label: "Item Description & Specifications",
          type: "text",
          required: true,
          startsFrom: {
            column: "part",
            take: {
              picked: [
                "description",
                "specification",
                "dimensions",
                "manufacturer",
                "technicalSpecs",
              ],
            },
          },
        },
        {
          key: "quantity",
          label: "Quantity",
          type: "number",
          required: true,
          positive: true,
          startsFrom: { column: "part", take: { picked: ["quantity"] } },
        },
        {
          key: "uom",
          label: "UOM",
          type: "text",
          startsFrom: { column: "part", take: { picked: ["unit"] } },
        },
        {
          key: "unitPrice",
          label: "Vendor Unit Price (GHS)",
          type: "currency",
          systemFilled: true,
          systemNote: forVendor,
        },
        {
          key: "totalPrice",
          label: "Vendor Total Price (GHS)",
          type: "currency",
          systemFilled: true,
          systemNote: forVendor,
        },
        {
          key: "leadTime",
          label: "Lead Time (Days)",
          type: "number",
          systemFilled: true,
          systemNote: forVendor,
        },
      ],
    },
    {
      key: "terms",
      label: "4.0 Standard IMHOGEN terms & conditions",
      type: "table",
      confirmRemove: true,
      blankRowsIgnored: true,
      rowName: { column: "sn", fallback: "Term" },
      columns: [
        { key: "sn", label: "SN", type: "text", numbered: true },
        { key: "term", label: "Term", type: "longText", required: true },
      ],
    },
    {
      key: "sentToVendors",
      label:
        "Has this RFQ been officially sent to at least 3 competing vendors?",
      type: "select",
      options: yesNo,
      section: dispatch,
    },
    {
      key: "poSignature",
      label: "Procurement Officer Signature",
      type: "signature",
      signedBy: ["PO"],
      section: dispatch,
    },
    {
      key: "signedDate",
      label: "Date",
      type: "date",
      systemFilled: true,
      systemNote: "Filled in when the Procurement Officer signs",
      section: dispatch,
    },
  ],
})
