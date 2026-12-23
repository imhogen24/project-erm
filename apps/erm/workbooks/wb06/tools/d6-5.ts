import { REVISION_LOG, YES, revisionStatuses, yesNo } from "@/lib/revision-log"
import { defineTool } from "@imhogen/engine/tools/define-tool"

const tracking = "1.0 Tracking metadata"

const tracker = "2.0 Revision tracker"

const verification = "3.0 Log verification"

// D6.5, Master Revision Log, Workbook 6 Tier 1, in the Client feedback
// folder, once per review round after that round's D6.4 locks. It starts on
// one Pending row per comment of the round's D6.3, then one per request of
// its D6.4 (server/review/revision-log.ts). The PM rewords, adds and sets
// each row's status, confirms nothing from D6.4 was missed, signs and
// submits, which locks D6.5. 1.0's totals follow the rows. The client never
// sees it; nobody approves it.
export const d65 = defineTool({
  id: REVISION_LOG,
  name: "Master Revision Log",
  workbook: "wb06",
  tier: 1,
  locksOnSubmit: true,
  submitWhen: [
    {
      field: "allTransferred",
      is: YES,
      message: "Answer Yes once every D6.4 request is in the log",
    },
  ],
  fields: [
    {
      key: "projectManager",
      label: "Project Manager",
      type: "text",
      systemFilled: true,
      section: tracking,
    },
    {
      key: "projectClient",
      label: "Project / Client Name",
      type: "text",
      systemFilled: true,
      section: tracking,
    },
    {
      key: "totalRevisions",
      label: "Total Revisions Logged",
      type: "number",
      systemFilled: true,
      section: tracking,
    },
    {
      key: "openRevisions",
      label: "Open Revisions",
      type: "number",
      systemFilled: true,
      section: tracking,
    },
    {
      key: "revisions",
      label: tracker,
      type: "table",
      required: true,
      confirmRemove: true,
      rowName: { column: "sn", fallback: "Revision" },
      columns: [
        { key: "sn", label: "SN", type: "text", numbered: "2" },
        {
          key: "source",
          label: "Source (D6.3 / D6.4)",
          type: "text",
          required: true,
          placeholders: ["e.g. Scope Revision Sheet"],
        },
        {
          key: "change",
          label: "Specific Change Requested",
          type: "longText",
          required: true,
          placeholders: ["e.g. Increase heating chamber volume by 15%"],
        },
        {
          key: "status",
          label: "Current Status",
          type: "select",
          required: true,
          options: revisionStatuses,
        },
        {
          key: "notes",
          label: "PM Notes",
          type: "longText",
          placeholders: ["e.g. Requires major CAD rework"],
        },
      ],
    },
    {
      key: "allTransferred",
      label:
        "Have all items from the D6.4 Client Form been accurately transferred to this log?",
      type: "select",
      required: true,
      options: yesNo,
      section: verification,
    },
    {
      key: "pmSignature",
      label: "Project Manager Signature",
      type: "signature",
      signedBy: ["PM"],
      section: verification,
    },
    {
      key: "signedDate",
      label: "Date",
      type: "date",
      systemFilled: true,
      systemNote: "Filled in when the Project Manager signs",
      section: verification,
    },
  ],
})
