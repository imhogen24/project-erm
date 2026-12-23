import { FINAL_BILLING, YES, yesNo } from "@/lib/final-billing"
import { HANDOVER_CERTIFICATE } from "@/lib/handover-certificate"
import { defineTool } from "@imhogen/engine/tools/define-tool"

const metadata = "1.0 Billing metadata"

const summary = "2.0 Financial summary"

const directive = "3.0 Accounting directive"

const closure = "4.0 Commercial closure"

// D11.5, Final Billing Authorization (Workbook 11, both tiers), its last
// tool: open once D11.4 locks. The Finance Officer checks the handover
// certificate, confirms the contract value, which starts on D3.2's, against
// what D3.2 says has been received, sets the final invoice's payment terms
// and submits; the balance is worked out silently. The Head of Engineering
// signs as Head of Operations, which approves and locks it and tells the
// FO to raise the final invoice (Workbook 3) and the PM that it is
// authorized (server/delivery/final-billing.ts).
export const finalBilling = defineTool({
  id: FINAL_BILLING,
  name: "Final Billing Authorization",
  workbook: "wb11",
  tier: "both",
  signInTurn: { order: ["heSignature"], approves: "heSignature" },
  submitWhen: [
    {
      field: "handoverVerified",
      is: YES,
      message: "Verify the Final Handover Certificate (D11.4), then answer Yes",
    },
    {
      field: "invoiceAuthorized",
      is: YES,
      message: "Answer Yes to authorize the final invoice",
    },
    {
      field: "phaseClosed",
      is: YES,
      message: "Answer Yes once Phase 11 is closed",
    },
  ],
  announcesOnLock: [
    {
      notifies: ["FO"],
      message:
        "Raise the final invoice. Outstanding balance: [outstandingBalance]. Payment terms: [paymentTerms]",
    },
    {
      notifies: ["PM"],
      message: "Final billing is authorized.",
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
      key: "noticeDate",
      label: "Notice Date",
      type: "date",
      required: true,
      section: metadata,
    },
    {
      key: "projectName",
      label: "Project Name",
      type: "text",
      systemFilled: true,
      section: metadata,
    },
    {
      key: "signOffRef",
      label: "Client Sign-off Ref",
      type: "pdfPreview",
      source: { tool: HANDOVER_CERTIFICATE },
      section: metadata,
    },
    {
      key: "contractValue",
      label: "Total Approved Contract Value (GHS)",
      type: "currency",
      required: true,
      section: summary,
    },
    {
      key: "paymentsReceived",
      label: "Total Payments Received to Date (GHS)",
      type: "text",
      systemFilled: true,
      section: summary,
    },
    {
      key: "outstandingBalance",
      label: "Outstanding Balance to be Invoiced (GHS)",
      type: "text",
      systemFilled: true,
      section: summary,
    },
    // What D3.2 says has been received, as a number, which the balance is
    // worked out from while the value is typed.
    {
      key: "receivedSoFar",
      label: "Received so far (GHS)",
      type: "currency",
      systemFilled: true,
      hidden: true,
      section: summary,
    },
    {
      key: "handoverVerified",
      label: "Has the Final Handover Certificate (D11.4) been verified?",
      type: "select",
      options: yesNo,
      required: true,
      section: directive,
    },
    {
      key: "invoiceAuthorized",
      label:
        "Is Finance authorized to immediately issue the final milestone invoice?",
      type: "select",
      options: yesNo,
      required: true,
      section: directive,
    },
    {
      key: "paymentTerms",
      label: "Payment Terms on Final Invoice",
      type: "text",
      required: true,
      placeholder: "Net 15 Days",
      section: directive,
    },
    {
      key: "phaseClosed",
      label:
        "Is Phase 11 officially closed, transitioning the project to Phase 12 (Post-Project Support)?",
      type: "select",
      options: yesNo,
      required: true,
      section: closure,
    },
    {
      key: "heSignature",
      label: "Head of Operations Signature",
      type: "signature",
      signedBy: ["HE"],
      section: closure,
    },
    {
      key: "signedDate",
      label: "Date",
      type: "date",
      systemFilled: true,
      systemNote: "Filled in when the Head of Engineering signs",
      section: closure,
    },
  ],
})
