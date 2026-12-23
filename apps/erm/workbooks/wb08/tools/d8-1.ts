import { DONE, JOB_PROCESS, PENDING, taskStatuses } from "@/lib/job-process"
import { NO, SAFETY_BRIEFING, YES, yesNo } from "@/lib/safety-briefing"
import { defineTool } from "@imhogen/engine/tools/define-tool"

const metadata = "1.0 Work order metadata"

const tasks = "2.0 Task allocation & routing"

const roadblocks = "3.0 Issues & roadblocks log"

const closure = "4.0 Shift closure"

// D8.1, Job Process Sheet, Workbook 8 on both tiers, the third tool of each
// shift. The project holds one per shift, started only for a day whose
// D8.3 briefing is locked (its `manyRecords`). The Workshop Supervisor sets
// the shift's target and gives each task to a technician briefed on that
// shift's D8.3, marks tasks Done as they finish and signs each one off on
// the draft. At the end of the shift the WS says whether a breakdown or
// shortage held work up, which tells the PM on submit, confirms the work
// against the drawings, signs and submits. The Lead Engineer approves,
// which locks it and tells the WS, or sends it back.
export const d81 = defineTool({
  id: JOB_PROCESS,
  name: "Job Process Sheet",
  workbook: "wb08",
  tier: "both",
  manyRecords: {
    noun: "Shift",
    field: "shiftDate",
    picked: "date",
    needsLocked: SAFETY_BRIEFING,
    listed: ["shiftDate", "supervisor", "target"],
  },
  submitNeeds: [
    {
      field: "escalationNotes",
      message: "Give the details of the breakdown or shortage",
      unless: { field: "roadblocks", is: NO },
    },
    { field: "wsSignature", message: "Sign the work order before submitting" },
  ],
  submitWhen: [
    {
      field: "verified",
      is: YES,
      message:
        "Answer Yes once the finished tasks are checked against the drawings",
    },
  ],
  announcesOnSubmit: {
    notifies: ["PM"],
    message:
      "A machine breakdown or material shortage held up the shift of [shiftDate]: [escalationNotes]",
    when: { field: "roadblocks", is: YES },
  },
  announcesOnLock: {
    notifies: ["WS"],
    message:
      "The Lead Engineer approved the work order for the shift of [shiftDate]",
  },
  fields: [
    {
      key: "supervisor",
      label: "Supervisor",
      type: "select",
      required: true,
      options: [],
      optionsFromPeople: { from: "staff", roles: ["WS"] },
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
      key: "shiftDate",
      label: "Date of Work",
      type: "date",
      systemFilled: true,
      section: metadata,
    },
    {
      key: "target",
      label: "Target Output for Shift",
      type: "text",
      required: true,
      section: metadata,
    },
    {
      key: "tasks",
      label: tasks,
      type: "table",
      required: true,
      startsWithRow: true,
      columns: [
        { key: "sn", label: "SN", type: "text", numbered: "2" },
        {
          key: "description",
          label: "Task Description",
          type: "text",
          required: true,
        },
        {
          key: "drawing",
          label: "Reference Drawing #",
          type: "text",
          required: true,
        },
        {
          key: "technician",
          label: "Assigned Technician / Welder",
          type: "select",
          required: true,
          options: [],
          optionsFrom: {
            tool: SAFETY_BRIEFING,
            field: "attendance",
            column: "technician",
            matchedOn: "shiftDate",
          },
        },
        {
          key: "machinery",
          label: "Required Machinery",
          type: "text",
          required: true,
        },
        {
          key: "hours",
          label: "Allocated Time (Hrs)",
          type: "number",
          required: true,
          positive: true,
        },
        {
          key: "status",
          label: "Status",
          type: "select",
          required: true,
          options: taskStatuses,
          startsAs: PENDING,
          tones: { [DONE]: "good" as const },
        },
        {
          key: "signOff",
          label: "Supervisor Sign-off",
          type: "signature",
          signedBy: ["WS"],
          signableWhen: { column: "status", is: DONE },
        },
      ],
    },
    {
      key: "roadblocks",
      label:
        "Did any machine breakdowns or material shortages prevent task completion today?",
      type: "select",
      options: yesNo,
      required: true,
      section: roadblocks,
    },
    {
      key: "escalationNotes",
      label: "Details / Escalation Notes",
      type: "longText",
      onlyWhen: { field: "roadblocks", is: YES },
      section: roadblocks,
    },
    {
      key: "verified",
      label:
        "Are all completed tasks physically verified against the engineering drawings?",
      type: "select",
      options: yesNo,
      required: true,
      section: closure,
    },
    {
      key: "wsSignature",
      label: "Supervisor Signature",
      type: "signature",
      signedBy: ["WS"],
      section: closure,
    },
    {
      key: "signedDate",
      label: "Date",
      type: "date",
      systemFilled: true,
      systemNote: "Filled in when the Workshop Supervisor signs",
      section: closure,
    },
  ],
})
