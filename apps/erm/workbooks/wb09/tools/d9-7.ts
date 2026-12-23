import { T3_QUOTE } from "@/lib/project-brief"
import {
  NOT_APPLICABLE,
  OPEN,
  PASS,
  RELEASE_CERTIFICATE,
  STATEMENT,
  WAIVED,
  YES,
  NO,
  verificationStatuses,
  yesNo,
} from "@/lib/release-certificate"
import { defineTool } from "@imhogen/engine/tools/define-tool"

const metadata = "1.0 Certificate metadata"

const compliance = "2.0 Comprehensive test compliance verification"

const clearance = "3.0 NCR clearance check"

const authorization = "4.0 Final quality authorization"

// D9.7, Final QA Release Certificate, Workbook 9 on both tiers, one per
// project, open once D9.4's first run locks. The app fills 2.0 from the
// latest run of each inspection (PASS, WAIVED or a red Open) and lists
// every NCR (server/quality/release.ts). The QA Officer gives the serial
// number and the day, answers 3.0 as the records stand, signs and submits,
// refused while an inspection is Open or an NCR is open. The Lead Engineer
// signs, then the Head of Engineering, which approves and locks it.
export const d97 = defineTool({
  id: RELEASE_CERTIFICATE,
  name: "Final QA Release Certificate",
  workbook: "wb09",
  tier: "both",
  signInTurn: {
    order: ["leSignature", "heSignature"],
    approves: "heSignature",
  },
  submitNeeds: [
    {
      field: "qaSignature",
      message: "Sign as the Lead QA Officer before submitting",
    },
  ],
  announcesOnLock: {
    notifies: ["PM"],
    message: "The unit passed quality control and is released",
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
      key: "prSet",
      label: "Reference Pr-Set",
      type: "pdfPreview",
      source: { tool: "P1.6", tier3: T3_QUOTE },
      section: metadata,
    },
    {
      key: "serialNumber",
      label: "Serial / Build Number",
      type: "text",
      required: true,
      section: metadata,
    },
    {
      key: "releaseDate",
      label: "Date of Release",
      type: "date",
      required: true,
      section: metadata,
    },
    {
      key: "compliance",
      label: compliance,
      type: "table",
      systemFilled: true,
      readOnly: true,
      columns: [
        { key: "sn", label: "SN", type: "text", numbered: "2" },
        { key: "document", label: "Required QA Document", type: "text" },
        { key: "report", label: "Document ID", type: "pdfPreview" },
        {
          key: "status",
          label: "Verification Status",
          type: "select",
          options: verificationStatuses,
          tones: { [PASS]: "good", [WAIVED]: "good", [OPEN]: "bad" },
          warnsOn: [OPEN],
        },
        { key: "datePassed", label: "Date Passed", type: "date" },
        { key: "initials", label: "QA Officer Initials", type: "text" },
      ],
    },
    {
      key: "ncrsRaised",
      label: "Were any Non-Conformance Reports (D9.5) raised during testing?",
      type: "select",
      options: yesNo,
      required: true,
      section: clearance,
    },
    {
      key: "allReworked",
      label:
        "If Yes, have all NCRs been successfully reworked (D9.6) and re-tested?",
      type: "select",
      options: [YES, NO, NOT_APPLICABLE],
      required: true,
      section: clearance,
    },
    {
      key: "ncrs",
      label: "List Cleared NCR Numbers",
      type: "table",
      systemFilled: true,
      readOnly: true,
      section: clearance,
      columns: [
        { key: "ncrNumber", label: "NCR Number", type: "text" },
        { key: "decision", label: "Decision", type: "text" },
        { key: "report", label: "Report", type: "pdfPreview" },
      ],
    },
    {
      key: "statement",
      label: "Statement",
      type: "text",
      systemFilled: true,
      fixedValue: STATEMENT,
      section: authorization,
    },
    {
      key: "qaSignature",
      label: "Lead QA Officer Signature",
      type: "signature",
      signedBy: ["QA"],
      section: authorization,
    },
    {
      key: "qaSignedDate",
      label: "Date",
      type: "date",
      systemFilled: true,
      systemNote: "Filled in when the QA Officer signs",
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
      key: "leSignedDate",
      label: "Date",
      type: "date",
      systemFilled: true,
      systemNote: "Filled in when the Lead Engineer signs",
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
      key: "heSignedDate",
      label: "Date",
      type: "date",
      systemFilled: true,
      systemNote: "Filled in when the Head of Engineering signs",
      section: authorization,
    },
  ],
})
