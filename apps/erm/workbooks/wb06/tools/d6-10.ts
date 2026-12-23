import {
  ACCEPTANCE_FORM,
  REQUEST_REVISIONS,
  YES,
  declarationIntro,
  decisions,
  termKeys,
  yesNo,
} from "@/lib/acceptance-form"
import { REVISED_TDP } from "@/lib/revised-tdp"
import { defineTool } from "@imhogen/engine/tools/define-tool"

const metadata = "1.0 Acceptance metadata"

const declaration = "2.0 Formal declaration of acceptance"

const decided = "Client decision"

const signatures = "3.0 Signatures"

const archival = "4.0 Document archival"

const whenSent = "Filled in when the form is sent to the client"

// A form the client sent back for revisions is never signed.
const signedUnlessSentBack = {
  field: "decision",
  isNot: REQUEST_REVISIONS,
}

// D6.10, Delivery & Acceptance Form, Workbook 6 Tier 1, in the Client
// feedback folder, once per review round after that round's D6.9 locks.
// The HE checks the signatory and the declaration, which start filled in
// with D6.8's version, and presses Send to client, which fixes them, emails
// the client and asks for their signature (server/review/acceptance-form).
// The client then accepts and signs, and the HE answers 4.0 Yes and
// countersigns, which locks D6.10; or the client asks for further
// revisions with a reason, which locks it and starts the next round at
// D6.1 (wb06's `again`). Only the HE saves the form; the client only signs
// or asks for revisions. Nobody approves it.
export const d610 = defineTool({
  id: ACCEPTANCE_FORM,
  name: "Delivery & Acceptance Form",
  workbook: "wb06",
  tier: 1,
  withoutSubmit: true,
  writers: ["HE"],
  signInTurn: {
    order: ["clientSignature", "heSignature"],
    from: "dispatchConfirmed",
  },
  freezesOnceSet: {
    field: "dateDispatched",
    fields: ["signatory", ...termKeys],
  },
  announcesOnLock: {
    notifies: ["PM", "HE"],
    message:
      "the client asked for further revisions, so the next review round starts at D6.1",
    when: { field: "decision", is: REQUEST_REVISIONS },
  },
  fields: [
    {
      key: "projectName",
      label: "Project Name",
      type: "text",
      systemFilled: true,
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
      key: "signatory",
      label: "Authorized Client Signatory",
      type: "text",
      required: true,
      section: metadata,
    },
    {
      key: "referenceTdp",
      label: "Reference TDP Version",
      type: "pdfPreview",
      source: { tool: REVISED_TDP },
      section: metadata,
    },
    {
      key: "tdpVersion",
      label: "TDP Version",
      type: "text",
      systemFilled: true,
      section: metadata,
    },
    {
      key: "dateDispatched",
      label: "Date Dispatched",
      type: "date",
      systemFilled: true,
      systemNote: whenSent,
      section: metadata,
    },
    {
      key: "leadPm",
      label: "IMHOGEN Lead PM",
      type: "text",
      systemFilled: true,
      section: metadata,
    },
    {
      key: "declarationIntro",
      label: declaration,
      type: "instruction",
      content: declarationIntro,
      section: declaration,
    },
    ...termKeys.map((key, index) => ({
      key,
      label: `Term ${index + 1}`,
      type: "longText" as const,
      required: true,
      section: declaration,
    })),
    {
      key: "decision",
      label: "Client Decision",
      type: "select",
      options: decisions,
      systemFilled: true,
      systemNote: "Filled in when the client signs or asks for revisions",
      section: decided,
    },
    {
      key: "revisionReason",
      label: "Reason for further revisions",
      type: "longText",
      systemFilled: true,
      onlyWhen: { field: "decision", is: REQUEST_REVISIONS },
      section: decided,
    },
    {
      key: "clientSignature",
      onlyWhen: signedUnlessSentBack,
      label: "Client Authorized Signature",
      type: "signature",
      signedBy: ["Client"],
      section: signatures,
    },
    {
      key: "clientSignedDate",
      onlyWhen: signedUnlessSentBack,
      label: "Date",
      type: "date",
      systemFilled: true,
      systemNote: "Filled in when the client signs",
      section: signatures,
    },
    {
      key: "heSignature",
      onlyWhen: signedUnlessSentBack,
      label: "IMHOGEN Head of Engineering",
      type: "signature",
      signedBy: ["HE"],
      signWhen: [
        {
          field: "vaultSaved",
          is: YES,
          message: "Save the signed form in the client vault, then answer Yes",
        },
      ],
      section: signatures,
    },
    {
      key: "heSignedDate",
      onlyWhen: signedUnlessSentBack,
      label: "Date",
      type: "date",
      systemFilled: true,
      systemNote: "Filled in when the Head of Engineering signs",
      section: signatures,
    },
    {
      key: "vaultSaved",
      onlyWhen: signedUnlessSentBack,
      label:
        "Has the fully executed D6.10 form been saved in the permanent client vault?",
      type: "select",
      options: yesNo,
      section: archival,
    },
    // When the email service took the form, which opens signing.
    {
      key: "dispatchConfirmed",
      label: "Sent and confirmed at",
      type: "text",
      systemFilled: true,
      hidden: true,
    },
  ],
})
