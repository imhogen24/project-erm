import { BILL_OF_MATERIALS } from "@/lib/bill-of-materials"
import { NO, PROCUREMENT_LIST, YES, yesNo } from "@/lib/procurement-list"
import { defineTool } from "@imhogen/engine/tools/define-tool"

const metadata = "1.0 Procurement metadata"

const budgetCheck = "Budget check"

const clearance = "4.0 Budget clearance"

const budgetLabel = "Total Allocated BOM Budget"

// D7.2, Procurement List & Budget Allocation, Workbook 7 on both tiers,
// opened when D7.1 locks. The PO groups the bill of materials into buying
// categories, starting on the sheet's four (server/procurement), each with
// its item count and budget, and lists the long-lead items. On Tier 1 the
// budget is D4.8's Total Approved Budget; Tier 3 has no D4.8, so the PO
// types it. Submitting works out the categories' total against it and tells
// the FO. Over budget, the FO gives the overrun reason; the FO answers 4.0
// Yes and signs, which locks D7.2, or sends it back.
export const d72 = defineTool({
  id: PROCUREMENT_LIST,
  name: "Procurement List & Budget Allocation",
  workbook: "wb07",
  tier: "both",
  signInTurn: { order: ["foSignature"], approves: "foSignature" },
  reviewFields: ["budgetAligned", "overrunReason"],
  reviewWhen: [
    {
      field: "budgetAligned",
      is: YES,
      message: "Answer Yes once the plan fits the budget and timeline",
    },
  ],
  reviewNeeds: [
    {
      field: "overrunReason",
      message: "Give the reason for going over budget before signing",
      unless: { field: "overBudget", is: NO },
    },
  ],
  fields: [
    {
      key: "procurementOfficer",
      label: "Procurement Officer",
      type: "text",
      systemFilled: true,
      section: metadata,
    },
    {
      key: "dateGenerated",
      label: "Date Generated",
      type: "date",
      systemFilled: true,
      section: metadata,
    },
    {
      key: "referenceBom",
      label: "Reference BOM",
      type: "pdfPreview",
      source: { tool: BILL_OF_MATERIALS },
      section: metadata,
    },
    {
      key: "allocatedBudget",
      label: `${budgetLabel} (D4.8)`,
      type: "text",
      systemFilled: true,
      onlyWhen: { locked: "D4.8" },
      section: metadata,
    },
    {
      key: "typedBudget",
      label: `${budgetLabel} (GHS)`,
      type: "currency",
      onlyWhen: { locked: "T3.D4.8a" },
      section: metadata,
    },
    {
      key: "categories",
      label: "2.0 Categorized procurement & budget check",
      type: "table",
      required: true,
      confirmRemove: true,
      subtotal: "budget",
      subtotalLabel: "Total of category budgets",
      rowName: { column: "sn", fallback: "Category" },
      columns: [
        { key: "sn", label: "SN", type: "text", numbered: "2" },
        {
          key: "category",
          label: "BOM Category",
          type: "text",
          required: true,
          unique: true,
        },
        {
          key: "items",
          label: "Total Items",
          type: "number",
          required: true,
          positive: true,
        },
        {
          key: "budget",
          label: "Allocated Budget (GHS)",
          type: "currency",
          required: true,
        },
        { key: "sourcing", label: "Target Sourcing Strategy", type: "text" },
        {
          key: "leadTimeWarning",
          label: "Critical Lead Time Warning",
          type: "text",
        },
      ],
    },
    {
      key: "overrun",
      label: "Over budget by",
      type: "text",
      systemFilled: true,
      warns: true,
      systemNote: "Within budget",
      section: budgetCheck,
    },
    {
      key: "overBudget",
      label: "Over budget",
      type: "select",
      options: yesNo,
      systemFilled: true,
      hidden: true,
    },
    {
      key: "longLeadItems",
      label: "3.0 Long-lead item identification",
      type: "table",
      startsWithRow: true,
      confirmRemove: true,
      blankRowsIgnored: true,
      rowName: { column: "sn", fallback: "Item" },
      columns: [
        { key: "sn", label: "SN", type: "text", numbered: "3" },
        {
          key: "description",
          label: "Critical Item Description",
          type: "text",
          required: true,
        },
        { key: "onSiteDate", label: "Required On-Site Date", type: "date" },
        { key: "maxLeadTime", label: "Max Allowable Lead Time", type: "text" },
        { key: "action", label: "Action Required", type: "longText" },
      ],
    },
    {
      key: "budgetAligned",
      label:
        "Is the procurement strategy aligned with the approved project budget and timeline?",
      type: "select",
      options: yesNo,
      required: true,
      section: clearance,
    },
    {
      key: "overrunReason",
      label: "Overrun reason",
      type: "longText",
      onlyWhen: { field: "overBudget", is: YES },
      section: clearance,
    },
    {
      key: "foSignature",
      label: "Signature",
      type: "signature",
      signedBy: ["FO"],
      section: clearance,
    },
    {
      key: "signedDate",
      label: "Date",
      type: "date",
      systemFilled: true,
      systemNote: "Filled in when the Finance Officer signs",
      section: clearance,
    },
  ],
})
