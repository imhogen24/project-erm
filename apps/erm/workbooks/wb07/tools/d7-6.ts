import {
  INCOMING_INSPECTION,
  PASS,
  REJECT,
  conditions,
  qaStatuses,
} from "@/lib/incoming-inspection"
import { PROCUREMENT_LIST, YES, yesNo } from "@/lib/procurement-list"
import { PURCHASE_ORDER } from "@/lib/purchase-order"
import { defineTool } from "@imhogen/engine/tools/define-tool"

const metadata = "1.0 Receiving metadata"

const discrepancy = "3.0 Discrepancy & escalation"

const handover = "4.0 Inventory handover"

// D7.6, Incoming Inspection Report, Workbook 7 on both tiers. One record per
// delivery against a D7.5 order, which the app starts, never a person: the
// first when the order is sent (its lock, `startsOnLock`), and a follow-up
// whenever a delivery locks with an item short or rejected, for what is
// still owed (`repeatsOnLock`; server/procurement/incoming-inspection.ts).
// The IO types the waybill and how many of each line came, then submits.
// The QA Officer inspects each line received in their own 2.0 table
// (`reviewFields`), answers 3.0 and 4.0 and signs, which locks it. Signing
// is refused while a line received is left uninspected, a rejection has no
// reason, or 3.0 says No to a delivery left short (lib/incoming-
// inspection.ts). A lock with 3.0 Yes tells the PM and PO.
export const d76 = defineTool({
  id: INCOMING_INSPECTION,
  name: "Incoming Inspection Report",
  workbook: "wb07",
  tier: "both",
  signInTurn: { order: ["qaSignature"], approves: "qaSignature" },
  reviewFields: ["inspection", "discrepancy", "vendorNotified", "handover"],
  reviewWhen: [
    {
      field: "handover",
      is: YES,
      message:
        "Answer Yes once every passed item is in the secure project staging area",
    },
  ],
  announcesOnLock: {
    notifies: ["PM", "PO"],
    message:
      "The delivery for [poNumber] was inspected with items missing, damaged or incorrectly specified. Anything still owed is on a follow-up delivery.",
    when: { field: "discrepancy", is: YES },
  },
  manyRecords: {
    noun: "delivery",
    field: "category",
    from: { tool: PROCUREMENT_LIST, field: "categories", column: "category" },
    listed: ["waybillNumber", "dateReceived"],
    needsLocked: PURCHASE_ORDER,
    startsOnLock: true,
    repeatsOnLock: true,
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
      key: "receivingQa",
      label: "Receiving QA Officer",
      type: "text",
      systemFilled: true,
      section: metadata,
    },
    {
      key: "dateReceived",
      label: "Date Received",
      type: "date",
      systemFilled: true,
      systemNote: "Filled in when the Inventory Officer submits the delivery",
      section: metadata,
    },
    {
      key: "poNumber",
      label: "Reference PO Number",
      type: "text",
      systemFilled: true,
      section: metadata,
    },
    {
      key: "orderPreview",
      label: "Purchase order",
      type: "pdfPreview",
      source: { tool: PURCHASE_ORDER },
      section: metadata,
    },
    {
      key: "waybillNumber",
      label: "Vendor Delivery/Waybill #",
      type: "text",
      required: true,
      section: metadata,
    },
    {
      key: "items",
      label: "2.0 Item inspection log: received",
      type: "table",
      required: true,
      rowsFrom: { tool: PURCHASE_ORDER, field: "lines", keyedBy: "sn" },
      columns: [
        { key: "sn", label: "SN", type: "text", systemFilled: true },
        {
          key: "description",
          label: "Item Description (From PO)",
          type: "text",
          systemFilled: true,
        },
        {
          key: "qtyOrdered",
          label: "Qty Ordered",
          type: "number",
          systemFilled: true,
        },
        {
          key: "qtyReceived",
          label: "Qty Received",
          type: "number",
          required: true,
        },
      ],
    },
    {
      key: "inspection",
      label: "2.0 Item inspection log: QA inspection",
      type: "table",
      rowsFrom: { tool: PURCHASE_ORDER, field: "lines", keyedBy: "sn" },
      columns: [
        { key: "sn", label: "SN", type: "text", systemFilled: true },
        {
          key: "description",
          label: "Item Description (From PO)",
          type: "text",
          systemFilled: true,
        },
        {
          key: "visualCondition",
          label: "Visual Condition",
          type: "select",
          options: conditions,
        },
        {
          key: "specMatch",
          label: "Spec Match?",
          type: "select",
          options: yesNo,
        },
        {
          key: "qaStatus",
          label: "QA Status",
          type: "select",
          options: qaStatuses,
          tones: { [PASS]: "good", [REJECT]: "bad" },
        },
        {
          key: "notes",
          label: "Notes / Reason for Rejection",
          type: "longText",
        },
      ],
    },
    {
      key: "discrepancy",
      label: "Were any items Missing, Damaged, or Incorrectly Specified?",
      type: "select",
      options: yesNo,
      required: true,
      section: discrepancy,
    },
    {
      key: "vendorNotified",
      label: "If Yes, has the Vendor been notified for immediate replacement?",
      type: "select",
      options: yesNo,
      onlyWhen: { field: "discrepancy", is: YES },
      section: discrepancy,
    },
    {
      key: "handover",
      label:
        'Have all "PASSED" items been physically moved to the secure project staging area?',
      type: "select",
      options: yesNo,
      required: true,
      section: handover,
    },
    {
      key: "qaSignature",
      label: "QA Officer Signature",
      type: "signature",
      signedBy: ["QA"],
      section: handover,
    },
    {
      key: "signedDate",
      label: "Date",
      type: "date",
      systemFilled: true,
      systemNote: "Filled in when the QA Officer signs",
      section: handover,
    },
  ],
})
