import {
  FAIL,
  PASS,
  QA_CHECKLIST,
  YES,
  passOrFail,
  prepChecks,
  yesNo,
} from "@/lib/qa-checklist"
import { defineTool } from "@imhogen/engine/tools/define-tool"

const metadata = "1.0 Preparation metadata"

const verification = "2.0 Document & equipment verification"

const authorization = "3.0 Authorization to commence testing"

const allPass = {
  field: "checks",
  column: "status",
  is: PASS,
  message: "Every item must Pass before testing starts",
}

const latest = {
  field: "latestRevisions",
  is: YES,
  message: "Answer Yes once every document is the latest locked revision",
}

// D9.1, QA Testing Checklist, Workbook 9 on both tiers, one per project and
// the workbook's first tool. The QA Officer checks the five documents and
// tools testing needs, marking each Pass or Fail with a note on a Fail,
// confirms the documents are the latest locked revisions, signs and
// submits, which locks it. A Fail row or a No keeps it from being signed
// or submitted, so D9.2 stays closed. The lock tells the PM and the LE
// that testing has started.
export const d91 = defineTool({
  id: QA_CHECKLIST,
  name: "QA Testing Checklist",
  workbook: "wb09",
  tier: "both",
  locksOnSubmit: true,
  submitNeeds: [
    {
      field: "qaSignature",
      message: "Sign as the QA Officer before submitting",
    },
  ],
  submitWhen: [allPass, latest],
  announcesOnLock: {
    notifies: ["PM", "LE"],
    message:
      "The QA testing checklist is signed and testing has started. The unit is at [unitLocation].",
  },
  fields: [
    {
      key: "qaOfficer",
      label: "Assigned QA Officer",
      type: "select",
      required: true,
      options: [],
      optionsFromPeople: { from: "staff", roles: ["QA"] },
      section: metadata,
    },
    {
      key: "noticeRef",
      label: "Fabrication Notice Ref",
      type: "pdfPreview",
      source: { tool: "D8.6" },
      section: metadata,
    },
    {
      key: "prepDate",
      label: "Date of Prep",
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
      key: "unitLocation",
      label: "Physical Location of Unit",
      type: "text",
      required: true,
      section: metadata,
    },
    {
      key: "leadEngineer",
      label: "Lead Engineer",
      type: "select",
      required: true,
      options: [],
      optionsFromPeople: { from: "staff", roles: ["LE"] },
      section: metadata,
    },
    {
      key: "checks",
      label: verification,
      type: "table",
      required: true,
      fixedRows: prepChecks,
      onlyFixedRows: true,
      columns: [
        {
          key: "item",
          label: "Required Item",
          type: "text",
          required: true,
        },
        {
          key: "location",
          label: "Reference Location",
          type: "text",
          required: true,
        },
        {
          key: "status",
          label: "Verification Status",
          type: "select",
          options: passOrFail,
          tones: { [PASS]: "good", [FAIL]: "bad" },
          required: true,
        },
        {
          key: "notes",
          label: "QA Notes",
          type: "text",
          requiredWhen: {
            column: "status",
            is: FAIL,
            message: "Say what is wrong with it",
          },
        },
      ],
    },
    {
      key: "latestRevisions",
      label: "Are all referenced documents the latest, locked revisions?",
      type: "select",
      options: yesNo,
      required: true,
      section: authorization,
    },
    {
      key: "qaSignature",
      label: "QA Officer Signature",
      type: "signature",
      signedBy: ["QA"],
      signWhen: [allPass, latest],
      section: authorization,
    },
    {
      key: "signedDate",
      label: "Date",
      type: "date",
      systemFilled: true,
      systemNote: "Filled in when the QA Officer signs",
      section: authorization,
    },
  ],
})
