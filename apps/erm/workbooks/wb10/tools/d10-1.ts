import { AS_BUILT_MODIFICATION, YES, yesNo } from "@/lib/as-built-modification"
import { MASTER_MODEL_DECOMPOSITION } from "@/server/drafting/model-decomposition"
import { defineTool } from "@imhogen/engine/tools/define-tool"

const metadata = "1.0 As-built metadata"

const log = "2.0 Shop floor modification log"

const sync = "3.0 Master file synchronization"

const approval = "4.0 Synchronization approval"

// D10.1, As-Built Modification Record, Workbook 10 on both tiers, its first
// tool. It opens when D9.8 locks. The Assigned Engineer lists every place
// the built machine differs from the locked CAD, confirms the CAD files are
// updated, and submits. The Lead Engineer signs, which approves and locks it
// and opens D10.2. The log may be empty when nothing changed on the shop
// floor.
export const d101 = defineTool({
  id: AS_BUILT_MODIFICATION,
  name: "As-Built Modification Record",
  workbook: "wb10",
  tier: "both",
  signInTurn: { order: ["leSignature"], approves: "leSignature" },
  submitWhen: [
    {
      field: "modelUpdated",
      is: YES,
      message:
        "Confirm the Master 3D Assembly has been updated before submitting",
    },
    {
      field: "drawingsExported",
      is: YES,
      message:
        'Confirm the 2D Manufacturing Drawings have been re-exported as "Rev-As-Built" before submitting',
    },
    {
      field: "bomUpdated",
      is: YES,
      message:
        "Confirm the Bill of Materials quantities have been updated before submitting",
    },
  ],
  fields: [
    {
      key: "executingCadEngineer",
      label: "Executing CAD Engineer",
      type: "select",
      required: true,
      options: [],
      optionsFromPeople: { from: "staff", roles: ["AE"] },
      section: metadata,
    },
    {
      key: "dateOfReview",
      label: "Date of Review",
      type: "date",
      required: true,
      notFuture: true,
      section: metadata,
    },
    {
      key: "modifications",
      label: log,
      type: "table",
      confirmRemove: true,
      rowName: { column: "sn", fallback: "Modification" },
      columns: [
        { key: "sn", label: "SN", type: "text", numbered: "2" },
        {
          key: "component",
          label: "Affected Component / Assembly",
          type: "text",
          required: true,
          optionsFrom: {
            tool: MASTER_MODEL_DECOMPOSITION,
            field: "items",
            column: "description",
          },
        },
        {
          key: "originalSpec",
          label: "Original D6.10 Specification",
          type: "text",
          required: true,
          startsFrom: { column: "component", take: { picked: ["material"] } },
        },
        {
          key: "actualModification",
          label: 'Actual "As-Built" Modification Made',
          type: "text",
          required: true,
        },
      ],
    },
    {
      key: "modelUpdated",
      label:
        "Have all modifications been explicitly updated in the Master 3D Assembly?",
      type: "select",
      options: yesNo,
      required: true,
      section: sync,
    },
    {
      key: "drawingsExported",
      label:
        'Have the 2D Manufacturing Drawings been re-exported as "Rev-As-Built"?',
      type: "select",
      options: yesNo,
      required: true,
      section: sync,
    },
    {
      key: "bomUpdated",
      label:
        "Have the Bill of Materials (BOM) quantities been updated to reflect actual usage?",
      type: "select",
      options: yesNo,
      required: true,
      section: sync,
    },
    {
      key: "leSignature",
      label: "Lead Engineer Signature",
      type: "signature",
      signedBy: ["LE"],
      section: approval,
    },
    {
      key: "signedDate",
      label: "Date",
      type: "date",
      systemFilled: true,
      systemNote: "Filled in when the Lead Engineer signs",
      section: approval,
    },
  ],
})
