import {
  COMPLETED,
  NO,
  RETRAIN,
  SITE_ACCEPTANCE,
  YES,
  trainingNote,
  trainingStatuses,
  yesNo,
} from "@/lib/site-acceptance"
import { defineTool } from "@/server/tools/define-tool"

const metadata = "1.0 Acceptance metadata"

const walkthrough = "2.0 Functional walkthrough checklist"

const training = "3.0 Operator training log (Liability Transfer)"

const closure = "4.0 Walkthrough closure"

// D11.3, Site Acceptance & Training Record (Workbook 11, both tiers): open
// once D11.2 locks. At the client's site the Field Engineer demonstrates
// each feature of the machine and trains the client's operators, who sign
// on the Field Engineer's screen (`onSite` in each row), and submits. The
// client then confirms each feature and 4.0 on their dashboard
// (`reviewFields`) and signs, which locks it and tells the Logistics
// Officer the handover certificate (D11.4) is open; or sends it back with
// a comment, which the Field Engineer and the PM read.
export const siteAcceptance = defineTool({
  id: SITE_ACCEPTANCE,
  name: "Site Acceptance & Training Record",
  workbook: "wb11",
  tier: "both",
  writers: ["LFE"],
  signInTurn: { order: ["clientSignature"], approves: "clientSignature" },
  reviewFields: ["acknowledgements", "satisfied"],
  reviewsAfresh: true,
  reviewWhen: [
    {
      field: "acknowledgements",
      column: "acknowledged",
      is: YES,
      message: "Every feature must be acknowledged Yes, or send it back",
    },
    {
      field: "satisfied",
      is: YES,
      message: "Answer Yes to sign, or send it back",
    },
  ],
  submitWhen: [
    {
      field: "operators",
      column: "training",
      is: COMPLETED,
      namesRows: true,
      message: "Retrain each operator and set them to Completed",
    },
  ],
  sendBackNotifies: ["PM"],
  announcesOnLock: {
    notifies: ["LO"],
    message:
      "The client accepted the site walkthrough and operator training. The handover certificate (D11.4) is open.",
  },
  fields: [
    {
      key: "leadEngineer",
      label: "Lead Field Engineer",
      type: "select",
      required: true,
      options: [],
      optionsFromPeople: { from: "staff", roles: ["LFE"] },
      section: metadata,
    },
    {
      key: "walkthroughDate",
      label: "Date of Walkthrough",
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
      key: "clientRepresentative",
      label: "Client Representative",
      type: "text",
      required: true,
      section: metadata,
    },
    {
      key: "walkthrough",
      label: walkthrough,
      type: "table",
      required: true,
      columns: [
        { key: "sn", label: "SN", type: "text", numbered: "2" },
        {
          key: "feature",
          label: "System / Feature Demonstrated",
          type: "text",
          required: true,
        },
        {
          key: "notes",
          label: "Engineer Notes",
          type: "text",
          required: true,
        },
      ],
    },
    {
      key: "acknowledgements",
      label: `${walkthrough}: client acknowledgement`,
      type: "table",
      required: true,
      rowsFrom: { field: "walkthrough", keyedBy: "sn" },
      columns: [
        { key: "sn", label: "SN", type: "text", numbered: "2" },
        {
          key: "feature",
          label: "System / Feature Demonstrated",
          type: "text",
          systemFilled: true,
        },
        {
          key: "acknowledged",
          label: "Client Acknowledged?",
          type: "select",
          required: true,
          options: yesNo,
          tones: { [YES]: "good", [NO]: "bad" },
        },
      ],
    },
    {
      key: "trainingNote",
      label: training,
      type: "instruction",
      content: trainingNote,
    },
    {
      key: "operators",
      label: "3.0 Operators trained",
      type: "table",
      required: true,
      startsWithRow: true,
      columns: [
        {
          key: "operatorName",
          label: "Operator Name",
          type: "text",
          required: true,
        },
        {
          key: "jobTitle",
          label: "Job Title",
          type: "text",
          required: true,
        },
        {
          key: "training",
          label: "Training Received (Safe Ops & E-Stops)",
          type: "select",
          required: true,
          options: trainingStatuses,
          tones: { [COMPLETED]: "good", [RETRAIN]: "bad" },
        },
        {
          key: "operatorSignature",
          label: "Operator Signature",
          type: "signature",
          signedBy: ["LFE"],
          onSite: true,
          namedFrom: "operatorName",
          signableWhen: { column: "training", is: COMPLETED },
        },
        {
          key: "trainingDate",
          label: "Date",
          type: "date",
          required: true,
        },
      ],
    },
    {
      key: "satisfied",
      label:
        "Are the client and their operators satisfied with the demonstration and training?",
      type: "select",
      required: true,
      options: yesNo,
      section: closure,
    },
    {
      key: "clientSignature",
      label: "Client Rep Signature",
      type: "signature",
      signedBy: ["Client"],
      section: closure,
    },
    {
      key: "signedDate",
      label: "Date",
      type: "date",
      systemFilled: true,
      systemNote: "Filled in when the client signs",
      section: closure,
    },
  ],
})
