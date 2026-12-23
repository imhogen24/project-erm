import {
  HANDOVER_CERTIFICATE,
  handoverIntro,
  handoverTermKeys,
} from "@/lib/handover-certificate"
import { defineTool } from "@imhogen/engine/tools/define-tool"

const metadata = "1.0 Handover metadata"

const declaration = "2.0 Formal declaration of acceptance"

const signatures = "3.0 Signatures"

const archival = "4.0 Document archival"

// D11.4, Final Handover Certificate (Workbook 11, both tiers): open once
// D11.3 locks. The Logistics Officer fills in the handover, which starts on
// the project's PM, the client's contact and D11.1's delivery address, may
// reword the declaration, and submits. The client signs on their
// dashboard, then the Head of Engineering countersigns for IMHOGEN, which
// approves and locks it; either may send it back with a comment instead.
// Locking records the handover and warranty start on the project, the day
// the client signed, and tells the client
// (server/delivery/handover-certificate.ts).
export const handoverCertificate = defineTool({
  id: HANDOVER_CERTIFICATE,
  name: "Final Handover Certificate",
  workbook: "wb11",
  tier: "both",
  writers: ["LO"],
  signInTurn: {
    order: ["clientSignature", "heSignature"],
    approves: "heSignature",
  },
  fields: [
    {
      key: "projectName",
      label: "Project / Machine Name",
      type: "text",
      systemFilled: true,
      section: metadata,
    },
    {
      key: "deliveryDate",
      label: "Delivery Date",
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
      key: "leadPm",
      label: "IMHOGEN Lead PM",
      type: "text",
      required: true,
      section: metadata,
    },
    {
      key: "signatory",
      label: "Authorized Client Signatory",
      type: "text",
      required: true,
      section: metadata,
    },
    {
      key: "installationSite",
      label: "Installation Site",
      type: "text",
      required: true,
      section: metadata,
    },
    {
      key: "declarationIntro",
      label: declaration,
      type: "instruction",
      content: handoverIntro,
      section: declaration,
    },
    ...handoverTermKeys.map((key, index) => ({
      key,
      label: `Term ${index + 1}`,
      type: "longText" as const,
      required: true,
      section: declaration,
    })),
    {
      key: "clientSignature",
      label: "Client Authorized Signature",
      type: "signature",
      signedBy: ["Client"],
      section: signatures,
    },
    {
      key: "clientSignedDate",
      label: "Date",
      type: "date",
      systemFilled: true,
      systemNote: "Filled in when the client signs",
      section: signatures,
    },
    {
      key: "heSignature",
      label: "IMHOGEN Lead Field Engineer",
      type: "signature",
      signedBy: ["HE"],
      section: signatures,
    },
    {
      key: "heSignedDate",
      label: "Date",
      type: "date",
      systemFilled: true,
      systemNote: "Filled in when the Head of Engineering signs",
      section: signatures,
    },
    {
      key: "executedCopy",
      label:
        "Has the fully executed D11.4 form been scanned and uploaded to the permanent project vault?",
      type: "fileLink",
      pdfOnly: true,
      section: archival,
    },
  ],
})
