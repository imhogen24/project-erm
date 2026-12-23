import {
  DONE,
  PRESENTATION_NOTES,
  closureAssignee,
  closureTasks,
  impressions,
  taskStatuses,
} from "@/lib/presentation-notes"
import { defineTool } from "@imhogen/engine/tools/define-tool"

const execution = "1.0 Meeting execution metadata"

const feedback = "2.0 Live feedback capture"

const sentiment = "3.0 Overall approval sentiment"

const closure = "4.0 Meeting closure & routing"

const signOff = "Sign-off"

// D6.3, Presentation Meeting Minutes, Workbook 6 Tier 1, in the Client
// feedback folder, once per review round after that round's D6.2 locks.
// 1.0 starts on the round's D6.2 meeting (server/review/presentation-
// notes.ts). The PM records each comment the client raised and IMHOGEN's
// answer, the client's impression and any showstoppers, marks both closing
// tasks Done, signs and submits, which locks D6.3. Nobody approves it.
export const d63 = defineTool({
  id: PRESENTATION_NOTES,
  name: "Presentation Meeting Minutes",
  workbook: "wb06",
  tier: 1,
  locksOnSubmit: true,
  submitWhen: [
    {
      field: "closure",
      column: "status",
      is: DONE,
      namesRows: true,
      message: "Mark every closing task Done before signing",
    },
  ],
  fields: [
    {
      key: "actualDate",
      label: "Actual Date",
      type: "date",
      required: true,
      section: execution,
    },
    {
      key: "leadPresenter",
      label: "Lead Presenter",
      type: "text",
      required: true,
      section: execution,
    },
    {
      key: "clientAttendees",
      label: "Client Attendees Present",
      type: "text",
      required: true,
      placeholder: "List names",
      section: execution,
    },
    {
      key: "noteTaker",
      label: "Note Taker",
      type: "select",
      required: true,
      options: [],
      optionsFromPeople: { from: "project" },
      section: execution,
    },
    {
      key: "comments",
      label: feedback,
      type: "table",
      required: true,
      startsWithRow: true,
      confirmRemove: true,
      columns: [
        { key: "sn", label: "SN", type: "text", numbered: "2" },
        {
          key: "module",
          label: "Design Module Addressed",
          type: "text",
          required: true,
          placeholders: ["e.g. Main Chassis"],
        },
        {
          key: "comment",
          label: "Client Comment / Question",
          type: "longText",
          required: true,
          placeholders: [
            'e.g. "Looks too bulky. Can we reduce the footprint?"',
          ],
        },
        {
          key: "response",
          label: "IMHOGEN Live Response / Clarification",
          type: "longText",
          placeholders: [
            "e.g. Explained that reducing footprint compromises motor stability. Client understood.",
          ],
        },
      ],
    },
    {
      key: "impression",
      label: "Client General Impression",
      type: "select",
      required: true,
      options: impressions,
      section: sentiment,
    },
    {
      key: "showstoppers",
      label: 'Were any immediate "Showstoppers" identified?',
      type: "longText",
      required: true,
      placeholder: "Yes or No, with details",
      section: sentiment,
    },
    {
      key: "closure",
      label: closure,
      type: "table",
      required: true,
      onlyFixedRows: true,
      fixedRows: closureTasks.map((task) => ({
        task,
        assignee: closureAssignee,
      })),
      columns: [
        { key: "task", label: "Task / Action Item", type: "text" },
        { key: "assignee", label: "Assignee", type: "text" },
        {
          key: "status",
          label: "Status",
          type: "select",
          required: true,
          options: taskStatuses,
        },
      ],
    },
    {
      key: "pmSignature",
      label: "Project Manager Signature",
      type: "signature",
      signedBy: ["PM"],
      section: signOff,
    },
    {
      key: "signedDate",
      label: "Date",
      type: "date",
      systemFilled: true,
      systemNote: "Filled in when the Project Manager signs",
      section: signOff,
    },
  ],
})
