import { REVISED_TDP } from "@/lib/revised-tdp"
import {
  FAIL,
  NO,
  PASS,
  REVISION_QA,
  YES,
  passOrFail,
  revisionChecks,
  yesNo,
} from "@/lib/revision-qa"
import { defineTool } from "@imhogen/engine/tools/define-tool"

const metadata = "1.0 QA metadata"

const authorization = "3.0 Final authorization for client transmittal"

// D6.9, Revision QA Sign-off, Workbook 6 Tier 1, in the Client feedback
// folder, once per review round after that round's D6.8 locks. 1.0 is the
// system's, with the round's D6.8 as the Reference TDP. The Lead Draftsman
// marks each 2.0 check Pass or Fail, a Fail with a comment, and answers
// 3.0. Submitting with No, which needs a Fail, locks this check and sends
// the round's D6.8 back to the AE with the comments (`onSubmit`); D6.9
// reopens for a fresh check once the AE signs D6.8 again. Submitting with
// Yes, which needs every check Pass, asks the HE, who signs, which locks it
// and opens D6.10, or sends it back to the LD. The matrix gives the LE RA
// too, but only the HE approves.
export const d69 = defineTool({
  id: REVISION_QA,
  name: "Revision QA Sign-off",
  workbook: "wb06",
  tier: 1,
  writers: ["LD"],
  approvers: ["HE"],
  signInTurn: { order: ["heSignature"], approves: "heSignature" },
  sendsBackTo: {
    field: "readyForLock",
    is: NO,
    tools: [REVISED_TDP],
    explainedBy: { field: "checklist", column: "comments" },
    onSubmit: true,
  },
  submitWhen: [
    {
      field: "checklist",
      column: "status",
      is: PASS,
      when: { field: "readyForLock", is: YES },
      message: "Answer Yes only when every check is Pass",
    },
    {
      field: "checklist",
      column: "status",
      some: FAIL,
      when: { field: "readyForLock", is: NO },
      message: "Answer No only when a check is Fail",
    },
  ],
  fields: [
    {
      key: "reviewingOfficer",
      label: "Reviewing Officer (Head of Engineering)",
      type: "text",
      systemFilled: true,
      section: metadata,
    },
    {
      key: "reviewDate",
      label: "Review Date",
      type: "date",
      systemFilled: true,
      systemNote: "The day the record was started",
      section: metadata,
    },
    {
      key: "referenceTdp",
      label: "Reference TDP",
      type: "pdfPreview",
      source: { tool: REVISED_TDP },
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
      key: "checklist",
      label: "2.0 Quality & compliance checklist",
      type: "table",
      required: true,
      confirmRemove: true,
      fixedRows: revisionChecks,
      columns: [
        { key: "sn", label: "SN", type: "text", numbered: "2" },
        {
          key: "point",
          label: "Verification Point",
          type: "text",
          required: true,
        },
        {
          key: "status",
          label: "Status (Pass / Fail)",
          type: "select",
          options: passOrFail,
          tones: { [PASS]: "good", [FAIL]: "bad" },
          required: true,
        },
        {
          key: "comments",
          label: "QA Officer Comments",
          type: "longText",
          requiredWhen: {
            column: "status",
            is: FAIL,
            message: "Say what failed",
          },
        },
      ],
    },
    {
      key: "readyForLock",
      label:
        "Is this design structurally sound, commercially viable, and ready for final client lock?",
      type: "select",
      options: yesNo,
      required: true,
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
