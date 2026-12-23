import { defineTool } from "@imhogen/engine/tools/define-tool"

import {
  FAIL,
  FINAL_OPERATIONAL_AUDIT,
  PASS,
  auditFormats,
  passFail,
  wearAreas,
  yesNo,
} from "@/lib/final-operational-audit"

const metadata = "1.0 Audit metadata"

const disposition = "4.0 Audit disposition"

// D12.4, Final Operational Audit Report (Workbook 12, both tiers): opens when
// D12.3 locks. QA compares design targets with actual performance, records
// operator feedback/wear, submits. LE signs, then HE signs to lock.
export const finalOperationalAudit = defineTool({
  id: FINAL_OPERATIONAL_AUDIT,
  name: "Final Operational Audit Report",
  workbook: "wb12",
  tier: "both",
  signInTurn: {
    order: ["leSignature", "heSignature"],
    approves: "heSignature",
  },
  announcesOnLock: [
    {
      notifies: ["FO"],
      message:
        "The final operational audit is locked. The closure record (D12.5) is open.",
    },
    {
      notifies: ["Client"],
      message:
        "The final operational audit is complete. View the audit on your dashboard.",
    },
  ],
  fields: [
    {
      key: "auditingEngineer",
      label: "Auditing Engineer",
      type: "select",
      required: true,
      options: [],
      optionsFromPeople: { from: "staff", roles: ["QA"] },
      section: metadata,
    },
    {
      key: "auditDate",
      label: "Audit Date",
      type: "date",
      required: true,
      notFuture: true,
      section: metadata,
    },
    {
      key: "projectName",
      label: "Project / Machine Name",
      type: "text",
      systemFilled: true,
      section: metadata,
    },
    {
      key: "auditFormat",
      label: "Audit Format",
      type: "select",
      required: true,
      options: auditFormats,
      section: metadata,
    },
    {
      key: "referencePrSet",
      label: "Reference Pr-Set",
      type: "pdfPreview",
      source: { tool: "P1.6", tier3: "T3.D1.15a" },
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
      key: "performance",
      label: "2.0 Performance vs. Pr-Set validation",
      type: "table",
      required: true,
      columns: [
        { key: "sn", label: "SN", type: "text", numbered: "2" },
        {
          key: "specification",
          label: "Original Specification (From Pr-Set)",
          type: "text",
          required: true,
        },
        {
          key: "actualPerformance",
          label: "Actual Observed Performance",
          type: "text",
          required: true,
        },
        {
          key: "status",
          label: "Status",
          type: "select",
          required: true,
          options: passFail,
          tones: { [PASS]: "good", [FAIL]: "bad" },
        },
        {
          key: "notes",
          label: "Engineer Notes",
          type: "text",
          requiredWhen: {
            column: "status",
            is: FAIL,
            message: "Give notes for a failed check",
          },
        },
      ],
    },
    {
      key: "wearInspection",
      label: "3.0 Operator feedback & wear inspection",
      type: "table",
      required: true,
      fixedRows: wearAreas.map((area) => ({ area })),
      onlyFixedRows: true,
      columns: [
        { key: "sn", label: "SN", type: "text", numbered: "3" },
        {
          key: "area",
          label: "Inspection Area",
          type: "text",
          required: true,
        },
        {
          key: "observation",
          label: "Observation",
          type: "text",
          required: true,
        },
        {
          key: "actionRequired",
          label: "Action Required",
          type: "text",
          required: true,
        },
      ],
    },
    {
      key: "performingOptimally",
      label:
        "Is the machine performing optimally under standard production loads as contracted?",
      type: "select",
      required: true,
      options: yesNo,
      section: disposition,
    },
    {
      key: "leSignature",
      label: "Auditing Engineer Signature",
      type: "signature",
      signedBy: ["LE"],
      section: disposition,
    },
    {
      key: "leSignedDate",
      label: "Date",
      type: "date",
      systemFilled: true,
      systemNote: "Filled in when the Lead Engineer signs",
      section: disposition,
    },
    {
      key: "heSignature",
      label: "Head of Engineering Signature",
      type: "signature",
      signedBy: ["HE"],
      section: disposition,
    },
    {
      key: "heSignedDate",
      label: "Date",
      type: "date",
      systemFilled: true,
      systemNote: "Filled in when the Head of Engineering signs",
      section: disposition,
    },
  ],
})
