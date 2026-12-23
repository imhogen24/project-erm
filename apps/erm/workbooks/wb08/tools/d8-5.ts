import {
  FAIL,
  IN_PROCESS_QC,
  PASS,
  REWORK,
  YES,
  pointStatuses,
} from "@/lib/in-process-qc"
import { ROUTING_TRAVELER, yesNo } from "@/lib/routing-traveler"
import { defineTool } from "@imhogen/engine/tools/define-tool"

const metadata = "1.0 Inspection metadata"

const points = "2.0 Critical inspection points"

const rework = "3.0 Rework & non-conformance"

const directive = "4.0 Routing directive"

// D8.5, In-Process QC Log, Workbook 8 on both tiers. It opens with the
// workbook. The project holds any number per D8.4 batch: the Workshop
// Supervisor presses New Inspection and picks the batch (its
// `manyRecords.of`), names the QA Officer, lists each point to check with
// its tolerance and submits. The QA Officer writes what they measured, a
// status and notes for each point in their own 2.0 table, whose rows follow
// the WS's (`rowsFrom`, as D7.6's), answers 3.0 and 4.0 and signs, which
// locks it. 4.0 is never Yes with a
// point marked FAIL, nor with one marked REWORK and no rework recorded
// (lib/in-process-qc.ts). The batch's result is its latest locked
// inspection, which D8.4 reads (server/fabrication/batch-qc.ts): cleared,
// the WS is told; held, the WS and the Lead Engineer are.
export const d85 = defineTool({
  id: IN_PROCESS_QC,
  name: "In-Process QC Log",
  workbook: "wb08",
  tier: "both",
  manyRecords: {
    noun: "Inspection",
    field: "batchName",
    of: ROUTING_TRAVELER,
    listed: ["batchName", "inspectionDate", "result"],
  },
  signInTurn: { order: ["qaSignature"], approves: "qaSignature" },
  reviewFields: ["results", "rework", "correctiveAction", "cleared"],
  reviewNeeds: [
    {
      field: "correctiveAction",
      message: "Describe the corrective action before signing",
      unless: { field: "rework", is: "No" },
    },
  ],
  announcesOnLock: [
    {
      notifies: ["WS"],
      message: "The QA Officer cleared [batchName] to proceed",
      when: { field: "cleared", is: YES },
    },
    {
      notifies: ["WS", "LE"],
      message:
        "The QA Officer held [batchName]: a later inspection must clear it",
      when: { field: "cleared", is: "No" },
    },
  ],
  fields: [
    {
      key: "batchName",
      label: "Batch",
      type: "text",
      systemFilled: true,
    },
    {
      key: "result",
      label: "Result",
      type: "text",
      systemFilled: true,
      hidden: true,
    },
    {
      key: "qaOfficer",
      label: "QA Officer",
      type: "select",
      required: true,
      options: [],
      optionsFromPeople: { from: "project", roles: ["QA"] },
      section: metadata,
    },
    {
      key: "inspectionDate",
      label: "Inspection Date",
      type: "date",
      required: true,
      section: metadata,
    },
    {
      key: "points",
      label: `${points}: to check`,
      type: "table",
      required: true,
      columns: [
        { key: "sn", label: "SN", type: "text", numbered: "2" },
        {
          key: "parameter",
          label: "Inspection Parameter",
          type: "text",
          required: true,
        },
        {
          key: "tolerance",
          label: "Tolerance / Spec",
          type: "text",
          required: true,
        },
      ],
    },
    {
      key: "results",
      label: `${points}: QA inspection`,
      type: "table",
      required: true,
      rowsFrom: { field: "points", keyedBy: "sn" },
      columns: [
        { key: "sn", label: "SN", type: "text", numbered: "2" },
        {
          key: "parameter",
          label: "Inspection Parameter",
          type: "text",
          systemFilled: true,
        },
        {
          key: "measured",
          label: "Actual Measured Value",
          type: "text",
          required: true,
        },
        {
          key: "status",
          label: "Status",
          type: "select",
          required: true,
          options: pointStatuses,
          tones: { [PASS]: "good" as const },
          warnsOn: [FAIL, REWORK],
        },
        {
          key: "notes",
          label: "QA Notes",
          type: "text",
          requiredUnless: { column: "status", is: PASS },
        },
      ],
    },
    {
      key: "rework",
      label: "Was any rework required during this inspection?",
      type: "select",
      options: yesNo,
      required: true,
      section: rework,
    },
    {
      key: "correctiveAction",
      label: "If Yes, describe corrective action taken",
      type: "longText",
      onlyWhen: { field: "rework", is: YES },
      section: rework,
    },
    {
      key: "cleared",
      label:
        "Is the structure cleared to proceed to the next fabrication stage (e.g. Coating)?",
      type: "select",
      options: yesNo,
      required: true,
      section: directive,
    },
    {
      key: "qaSignature",
      label: "QA Officer Signature",
      type: "signature",
      signedBy: ["QA"],
      section: directive,
    },
    {
      key: "signedDate",
      label: "Date",
      type: "date",
      systemFilled: true,
      systemNote: "Filled in when the QA Officer signs",
      section: directive,
    },
  ],
})
