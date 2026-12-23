import { REVISION_LOG, YES, yesNo } from "@/lib/revision-log"
import {
  CHANGE_ORDER,
  SCOPE_ASSESSMENT,
  directives,
  inScopeOptions,
} from "@/lib/scope-assessment"
import { defineTool } from "@imhogen/engine/tools/define-tool"

const metadata = "1.0 Assessment metadata"

const analysis = "2.0 Scope alignment & impact analysis"

const escalation = "3.0 Financial & schedule escalation"

const routing = "4.0 Approval routing"

// D6.6, Scope Assessment Report, Workbook 6 Tier 1, in the Client feedback
// folder, once per review round after that round's D6.5 locks. It starts on
// one row per D6.5 change that is not Rejected (server/review/
// scope-assessment.ts). The PM checks each against the D2.12 contract,
// estimates its hours and cost impact, gives it a directive and submits; a
// Change Order row needs the first 3.0 answer Yes. The LE approves by
// signing, which locks it, or sends it back. 1.0's totals follow the rows.
// The client never sees it.
export const d66 = defineTool({
  id: SCOPE_ASSESSMENT,
  name: "Scope Assessment Report",
  workbook: "wb06",
  tier: 1,
  signInTurn: { order: ["leSignature"], approves: "leSignature" },
  submitWhen: [
    {
      field: "changes",
      noRow: { directive: CHANGE_ORDER },
      namedBy: ["change"],
      when: { field: "changeOrderNeeded", is: "No" },
      message:
        "A Change Order Required change needs Yes to the Change Order question in 3.0",
    },
    {
      field: "readyForTickets",
      is: YES,
      message:
        "Answer Yes once the assessment is complete and ready for the Engineering Tickets (D6.7)",
    },
  ],
  fields: [
    {
      key: "assessingPm",
      label: "Assessing PM",
      type: "text",
      systemFilled: true,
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
      key: "contractPreview",
      label: "Reference Contract",
      type: "pdfPreview",
      source: { tool: "D2.12" },
      section: metadata,
    },
    {
      key: "revisionLogPreview",
      label: "Reference Revision Log",
      type: "pdfPreview",
      source: { tool: REVISION_LOG },
      section: metadata,
    },
    {
      key: "totalEffort",
      label: "Total Engineering Effort (Hours)",
      type: "number",
      systemFilled: true,
      section: metadata,
    },
    {
      key: "totalCostImpact",
      label: "Total Fabrication Cost Impact (GHS)",
      type: "currency",
      systemFilled: true,
      section: metadata,
    },
    {
      key: "changes",
      label: analysis,
      type: "table",
      required: true,
      confirmRemove: true,
      rowName: { column: "sn", fallback: "Change" },
      columns: [
        { key: "sn", label: "SN", type: "text", numbered: "2" },
        {
          key: "change",
          label: "Requested Change (From D6.5)",
          type: "longText",
          required: true,
          placeholders: ["e.g. Increase chamber volume by 15%"],
        },
        {
          key: "inScope",
          label: "In Scope?",
          type: "select",
          required: true,
          options: inScopeOptions,
        },
        {
          key: "effort",
          label: "Estimated Engineering Effort (Hours)",
          type: "number",
          required: true,
          placeholders: ["e.g. 24"],
        },
        {
          key: "costImpact",
          label: "Estimated Fabrication Cost Impact (GHS)",
          type: "currency",
          required: true,
          placeholders: ["e.g. 4500"],
        },
        {
          key: "directive",
          label: "Final Directive",
          type: "select",
          required: true,
          options: directives,
        },
      ],
    },
    {
      key: "changeOrderNeeded",
      label:
        "Do any requested changes require a commercial Change Order to be issued to the client?",
      type: "select",
      required: true,
      options: yesNo,
      section: escalation,
    },
    {
      key: "pastTimeline",
      label:
        'Do the approved "In Scope" changes push the project past the D4.8 Locked Timeline?',
      type: "select",
      required: true,
      options: yesNo,
      section: escalation,
    },
    {
      key: "readyForTickets",
      label:
        "Is the assessment complete and ready to be translated into Engineering Tickets (D6.7)?",
      type: "select",
      required: true,
      options: yesNo,
      section: routing,
    },
    {
      key: "leSignature",
      label: "Lead Engineer Signature",
      type: "signature",
      signedBy: ["LE"],
      section: routing,
    },
    {
      key: "signedDate",
      label: "Date",
      type: "date",
      systemFilled: true,
      systemNote: "Filled in when the Lead Engineer signs",
      section: routing,
    },
  ],
})
