import { DISPATCH_WAYBILL } from "@/lib/dispatch-waybill"
import {
  HANDOVER_NOTICE,
  YES,
  handoverChecks,
  vaultChecks,
  yesNo,
} from "@/lib/handover-notice"
import { defineTool } from "@imhogen/engine/tools/define-tool"

const metadata = "1.0 Handover metadata"

const directive = "3.0 Handover directive to finance & operations"

const ledger = "4.0 Final project ledger closure"

// D10.6, Delivery & Handover Notice, the last tool of Workbook 10 on both
// tiers. It opens when D10.5 locks. CR confirms the machine left (row 1,
// Yes once D11.1's waybill is locked, shown in its row), the client has
// the document package and the files are in the vault, then gives the
// final contract value, which starts on D3.2's, the warranty and what
// finance must do; the balance is worked out from D3.2. After submit the
// Logistics Officer signs, then the PM as Head of Operations, which
// approves and locks it and tells the client and the Finance Officer.
export const d106 = defineTool({
  id: HANDOVER_NOTICE,
  name: "Delivery & Handover Notice",
  workbook: "wb10",
  tier: "both",
  signInTurn: {
    order: ["loSignature", "pmSignature"],
    approves: "pmSignature",
  },
  submitWhen: [
    {
      field: "closure",
      column: "status",
      is: YES,
      namesRows: true,
      message: "Every check must be Yes",
    },
    {
      field: "engineeringClosed",
      is: YES,
      message: "Answer Yes once the engineering phase is closed",
    },
  ],
  announcesOnLock: [
    {
      notifies: ["Client"],
      message: "The documentation handover is complete.",
    },
    {
      notifies: ["FO"],
      message:
        "Final contract value: [finalContractValue]. Outstanding balance: [outstandingBalance]. Action required: [actionRequired]",
    },
  ],
  fields: [
    {
      key: "projectManager",
      label: "Project Manager",
      type: "select",
      required: true,
      options: [],
      optionsFromPeople: { from: "staff", roles: ["PM"] },
      section: metadata,
    },
    {
      key: "handoverDate",
      label: "Handover Date",
      type: "date",
      required: true,
      section: metadata,
    },
    {
      key: "projectClient",
      label: "Project / Client Name",
      type: "text",
      systemFilled: true,
      section: metadata,
    },
    {
      key: "receivingDepartment",
      label: "Receiving Department",
      type: "text",
      systemFilled: true,
      section: metadata,
    },
    {
      key: "closure",
      label: "2.0 Project closure verification",
      type: "table",
      required: true,
      fixedRows: handoverChecks.map(() => ({})),
      confirmRemove: true,
      columns: [
        {
          key: "task",
          label: "Task / Action Item",
          type: "text",
          required: true,
        },
        {
          key: "status",
          label: "Status",
          type: "select",
          options: yesNo,
          required: true,
        },
        {
          key: "reference",
          label: "Reference",
          type: "text",
          required: true,
          rowPreviews: [DISPATCH_WAYBILL],
          rowOptions: [[], [], vaultChecks],
          placeholders: ["", "Insert Email Link"],
        },
      ],
    },
    {
      key: "finalContractValue",
      label: "Final Contract Value (GHS)",
      type: "currency",
      required: true,
      section: directive,
    },
    {
      key: "outstandingBalance",
      label: "Outstanding Balance (GHS)",
      type: "text",
      systemFilled: true,
      section: directive,
    },
    {
      key: "clearedSoFar",
      label: "Total Amount Cleared (GHS)",
      type: "currency",
      systemFilled: true,
      hidden: true,
      section: directive,
    },
    {
      key: "warrantyStart",
      label: "Warranty Period Start Date",
      type: "date",
      required: true,
      section: directive,
    },
    {
      key: "warrantyEnd",
      label: "Warranty Expiration Date",
      type: "date",
      required: true,
      notBefore: "warrantyStart",
      section: directive,
    },
    {
      key: "actionRequired",
      label: "Action Required",
      type: "longText",
      required: true,
      placeholder:
        "Issue Final Milestone Invoice and schedule Client Training Session",
      section: directive,
    },
    {
      key: "engineeringClosed",
      label: "Is the Engineering phase of this project officially CLOSED?",
      type: "select",
      options: yesNo,
      required: true,
      section: ledger,
    },
    {
      key: "loSignature",
      label: "Logistics Officer Signature",
      type: "signature",
      signedBy: ["LO"],
      section: ledger,
    },
    {
      key: "pmSignature",
      label: "Head of Operations Signature",
      type: "signature",
      signedBy: ["PM"],
      section: ledger,
    },
    {
      key: "signedDate",
      label: "Date",
      type: "date",
      systemFilled: true,
      systemNote: "Filled in when the PM signs",
      section: ledger,
    },
  ],
})
