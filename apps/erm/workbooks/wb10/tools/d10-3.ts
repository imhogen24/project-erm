import {
  TECHNICAL_DATA_PACKAGE,
  VERIFIED,
  YES,
  deliverables,
  verifications,
  yesNo,
} from "@/lib/technical-data-package"
import { defineTool } from "@imhogen/engine/tools/define-tool"

const metadata = "1.0 Package metadata"

const protection = "3.0 Proprietary data protection check"

const authorization = "4.0 Package authorization"

// D10.3, Final Technical Data Package Manifest, Workbook 10 on both tiers.
// It opens when D10.2 locks. The Assigned Engineer lists the five documents
// the client receives: the brief and Pr-Set and the QA certificate shown
// from the app's records, the as-built drawings and the two manuals
// uploaded as PDFs. Each must be Included and Verified, and nothing
// confidential may go with them. The Lead Engineer signs, then the Head of
// Engineering, which approves and locks it.
export const d103 = defineTool({
  id: TECHNICAL_DATA_PACKAGE,
  name: "Final Technical Data Package Manifest",
  workbook: "wb10",
  tier: "both",
  signInTurn: {
    order: ["leSignature", "heSignature"],
    approves: "heSignature",
  },
  submitWhen: [
    {
      field: "deliverables",
      column: "included",
      is: YES,
      namesRows: true,
      message: "Every document must be Included in the package",
    },
    {
      field: "deliverables",
      column: "verification",
      is: VERIFIED,
      namesRows: true,
      message: "Every document must be Verified",
    },
    {
      field: "cadExcluded",
      is: YES,
      message: "Leave the native CAD files out of the package",
    },
    {
      field: "financeExcluded",
      is: YES,
      message: "Leave the internal financial documents out of the package",
    },
    {
      field: "ready",
      is: YES,
      message: "Answer Yes once the package is ready for handover",
    },
  ],
  fields: [
    {
      key: "compiledBy",
      label: "Compiled By",
      type: "select",
      required: true,
      options: [],
      optionsFromPeople: { from: "staff", roles: ["AE"] },
      section: metadata,
    },
    {
      key: "compilationDate",
      label: "Compilation Date",
      type: "date",
      required: true,
      notFuture: true,
      section: metadata,
    },
    {
      key: "clientOrganization",
      label: "Client Organization",
      type: "text",
      systemFilled: true,
      section: metadata,
    },
    {
      key: "deliveryMethod",
      label: "Package Delivery Method",
      type: "text",
      required: true,
      section: metadata,
    },
    {
      key: "deliverables",
      label: "2.0 Approved client deliverables",
      type: "table",
      required: true,
      onlyFixedRows: true,
      fixedRows: deliverables.map((_, index) => ({ sn: `2.${index + 1}` })),
      rowName: { column: "sn", fallback: "Document" },
      columns: [
        { key: "sn", label: "SN", type: "text" },
        {
          key: "description",
          label: "Document Description",
          type: "text",
          required: true,
        },
        {
          key: "file",
          label: "Internal File Reference / Version",
          type: "fileLink",
          pdfOnly: true,
          required: true,
          rowPreviews: deliverables.map(({ preview }) => preview),
        },
        {
          key: "included",
          label: "Included in Package?",
          type: "select",
          options: yesNo,
          required: true,
        },
        {
          key: "verification",
          label: "QA Verification",
          type: "select",
          options: verifications,
          required: true,
        },
      ],
    },
    {
      key: "cadExcluded",
      label:
        "Are all native 3D CAD files (.iam, .ipt) EXCLUDED from this package? (Unless contractually agreed)",
      type: "select",
      options: yesNo,
      required: true,
      section: protection,
    },
    {
      key: "financeExcluded",
      label:
        "Are all internal financial documents (D1.14 Costing, D7 POs) EXCLUDED from this package?",
      type: "select",
      options: yesNo,
      required: true,
      section: protection,
    },
    {
      key: "ready",
      label:
        "Is the Final Client TDP compiled, sanitized, and ready for handover?",
      type: "select",
      options: yesNo,
      required: true,
      section: authorization,
    },
    {
      key: "leSignature",
      label: "Lead Engineer Signature",
      type: "signature",
      signedBy: ["LE"],
      section: authorization,
    },
    {
      key: "heSignature",
      label: "Head of Engineering Signature",
      type: "signature",
      signedBy: ["HE"],
      section: authorization,
    },
    {
      key: "signedDate",
      label: "Date",
      type: "date",
      systemFilled: true,
      systemNote: "Filled in when the Head of Engineering signs",
      section: authorization,
    },
  ],
})
