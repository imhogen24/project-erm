import { ACCEPTANCE_FORM } from "@/lib/acceptance-form"
import {
  IN_PROCESS_QC,
  ROUTING_TRAVELER,
  YES,
  stages,
  yesNo,
} from "@/lib/routing-traveler"
import { defineTool } from "@imhogen/engine/tools/define-tool"

const metadata = "1.0 Batch metadata"

const routing = "2.0 Routing stages"

const holdPoints = "3.0 Hold points & QC triggers"

const completion = "4.0 Batch completion"

// D8.4, Fabrication Routing Traveler, Workbook 8 on both tiers. It opens
// with the workbook once D7.7 locks. The project holds one per batch: the
// Workshop Supervisor presses New Batch and types its name (its
// `manyRecords`, unique in the project). 2.0 holds the sheet's six stages
// (server/fabrication/routing-traveler.ts); the WS gives each a
// technician and a completion date and signs it off on the draft, in
// order, and a signed stage can no longer change. While the batch needs a
// D8.5 check before the coat, stage 6 waits for a locked D8.5 that clears
// it (server/fabrication/batch-qc.ts), and a held batch cannot be
// submitted. With the QC log attached, 3.0 opens the batch's latest locked
// D8.5. With every stage signed the WS answers 4.0 Yes, signs and
// submits; the Lead Engineer approves, which locks it and tells the WS,
// or sends it back.
export const d84 = defineTool({
  id: ROUTING_TRAVELER,
  name: "Fabrication Routing Traveler",
  workbook: "wb08",
  tier: "both",
  manyRecords: {
    noun: "Batch",
    field: "batchName",
    picked: "text",
    listed: ["batchName", "stages", "issuedBy"],
  },
  submitNeeds: [
    { field: "wsSignature", message: "Sign the traveler before submitting" },
  ],
  submitWhen: [
    {
      field: "complete",
      is: YES,
      message: "Answer Yes once the assembly is complete",
    },
  ],
  announcesOnLock: {
    notifies: ["WS"],
    message: "The Lead Engineer approved the traveler for [batchName]",
  },
  fields: [
    {
      key: "batchName",
      label: "Batch / Assembly Name",
      type: "text",
      systemFilled: true,
      section: metadata,
    },
    {
      key: "drawing",
      label: "Ref Drawing #",
      type: "pdfPreview",
      source: { tool: ACCEPTANCE_FORM },
      section: metadata,
    },
    {
      key: "issuedBy",
      label: "Traveler Issued By",
      type: "select",
      required: true,
      options: [],
      optionsFromPeople: { from: "staff", roles: ["WS"] },
      section: metadata,
    },
    {
      key: "dateIssued",
      label: "Date Issued",
      type: "date",
      required: true,
      section: metadata,
    },
    {
      key: "stages",
      label: routing,
      type: "table",
      required: true,
      onlyFixedRows: true,
      fixedRows: stages.map(({ stage }) => ({ stage })),
      columns: [
        { key: "stage", label: "Stage", type: "text" },
        {
          key: "process",
          label: "Process Description",
          type: "text",
          required: true,
        },
        {
          key: "tools",
          label: "Required Tools / Machinery",
          type: "text",
          required: true,
        },
        {
          key: "technician",
          label: "Assigned To",
          type: "select",
          required: true,
          options: [],
          optionsFromPeople: { from: "project", roles: ["T"] },
        },
        {
          key: "completedOn",
          label: "Date Completed",
          type: "date",
          required: true,
        },
        {
          key: "signOff",
          label: "Supervisor Sign-off",
          type: "signature",
          signedBy: ["WS"],
          signableWhen: {
            filled: ["process", "tools", "technician", "completedOn"],
          },
          inOrder: true,
          freezesRow: true,
        },
      ],
    },
    {
      key: "qcRequired",
      label:
        "Did this batch require a mandatory D8.5 In-Process QC check before Stage 6 (Coating)?",
      type: "select",
      options: yesNo,
      required: true,
      section: holdPoints,
    },
    {
      key: "qcAttached",
      label: "If Yes, is the QC Log signed and attached?",
      type: "select",
      options: yesNo,
      onlyWhen: { field: "qcRequired", is: YES },
      section: holdPoints,
    },
    {
      key: "qcLog",
      label: "D8.5 In-Process QC Log",
      type: "pdfPreview",
      source: { tool: IN_PROCESS_QC },
      onlyWhen: { field: "qcAttached", is: YES },
      section: holdPoints,
    },
    {
      key: "complete",
      label:
        "Is this physical assembly 100% complete and ready to be integrated into the final machine?",
      type: "select",
      options: yesNo,
      required: true,
      section: completion,
    },
    {
      key: "wsSignature",
      label: "Supervisor Signature",
      type: "signature",
      signedBy: ["WS"],
      section: completion,
    },
    {
      key: "signedDate",
      label: "Date",
      type: "date",
      systemFilled: true,
      systemNote: "Filled in when the Workshop Supervisor signs",
      section: completion,
    },
  ],
})
