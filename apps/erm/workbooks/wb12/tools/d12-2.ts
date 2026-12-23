import {
  COMPETENCY_LOG,
  NEEDS_RETRAINING,
  PASS,
  acknowledgment,
  competencyTasks,
  taskStatuses,
} from "@/lib/competency-log"
import { SITE_ACCEPTANCE } from "@/lib/site-acceptance"
import { defineTool } from "@imhogen/engine/tools/define-tool"

const metadata = "1.0 Evaluation metadata"

const checklist = "2.0 Practical competency checklist (per operator)"

const signing = "3.0 Formal training acknowledgment"

const everyTaskPassed = {
  field: "tasks",
  column: "status",
  is: PASS,
  message: "Every task must be at Pass before signing",
}

// D12.2, Operator Competency Log (Workbook 12, both tiers): open once D12.1
// locks. The Field Engineer raises one record for each operator trained on
// D11.3 and watches them do each task, giving an observation, Pass or Needs
// Retraining, and the operator's initials, on or after D12.1's training
// day. With every task at Pass, the operator and then the client's manager
// sign on the Field Engineer's screen (`onSite`); any edit afterwards clears
// both. Submitting locks the record and tells the PM the operator is
// competent (server/support/competency-log.ts).
export const competencyLog = defineTool({
  id: COMPETENCY_LOG,
  name: "Operator Competency Log",
  workbook: "wb12",
  tier: "both",
  locksOnSubmit: true,
  manyRecords: {
    noun: "assessment",
    field: "operator",
    from: { tool: SITE_ACCEPTANCE, field: "operators", column: "operatorName" },
    listed: ["operatorName", "evaluationDate", "tasks"],
    onePerRow: true,
  },
  submitWhen: [
    {
      ...everyTaskPassed,
      namesRows: true,
      message: "Retrain the operator and set each task to Pass",
    },
  ],
  submitNeeds: [
    { field: "operatorSignature", message: "The operator must sign" },
    { field: "managerSignature", message: "The client's manager must sign" },
  ],
  announcesOnLock: {
    notifies: ["PM"],
    message: "[operatorName] was assessed as competent to operate the machine.",
  },
  fields: [
    {
      key: "evaluatingEngineer",
      label: "Evaluating Engineer",
      type: "select",
      required: true,
      options: [],
      optionsFromPeople: { from: "staff", roles: ["LFE"] },
      section: metadata,
    },
    {
      key: "evaluationDate",
      label: "Evaluation Date",
      type: "date",
      required: true,
      section: metadata,
    },
    {
      key: "clientOrganization",
      label: "Client Organization",
      type: "text",
      systemFilled: true,
      section: metadata,
    },
    {
      key: "machineName",
      label: "Machine Name",
      type: "text",
      systemFilled: true,
      section: metadata,
    },
    {
      key: "operator",
      label: "Operator",
      type: "text",
      systemFilled: true,
      hidden: true,
      section: checklist,
    },
    {
      key: "operatorName",
      label: "Operator Name",
      type: "text",
      required: true,
      section: checklist,
    },
    {
      key: "jobTitle",
      label: "Job Title",
      type: "text",
      required: true,
      section: checklist,
    },
    {
      key: "tasks",
      label: "Tasks evaluated",
      type: "table",
      required: true,
      section: checklist,
      columns: [
        {
          key: "task",
          label: "Task Evaluated",
          type: "text",
          required: true,
        },
        {
          key: "observation",
          label: "Observation by Engineer",
          type: "text",
          required: true,
          placeholders: competencyTasks.map(({ example }) => example),
        },
        {
          key: "status",
          label: "Status",
          type: "select",
          required: true,
          options: taskStatuses,
          tones: { [PASS]: "good", [NEEDS_RETRAINING]: "bad" },
        },
        {
          key: "initials",
          label: "Operator Initials",
          type: "text",
          required: true,
        },
      ],
    },
    {
      key: "acknowledgment",
      label: signing,
      type: "instruction",
      content: acknowledgment,
      section: signing,
    },
    {
      key: "operatorSignature",
      label: "Operator Signature",
      type: "signature",
      signedBy: ["LFE"],
      onSite: true,
      namedFrom: "operatorName",
      signWhen: [everyTaskPassed],
      section: signing,
    },
    {
      key: "operatorSignedDate",
      label: "Date",
      type: "date",
      systemFilled: true,
      systemNote: "Filled in when the operator signs",
      section: signing,
    },
    {
      key: "clientContact",
      label: "Client Contact",
      type: "text",
      systemFilled: true,
      hidden: true,
      section: signing,
    },
    {
      key: "managerSignature",
      label: "Client Manager Signature",
      type: "signature",
      signedBy: ["LFE"],
      onSite: true,
      namedFrom: "clientContact",
      signWhen: [everyTaskPassed],
      section: signing,
    },
    {
      key: "managerSignedDate",
      label: "Date",
      type: "date",
      systemFilled: true,
      systemNote: "Filled in when the client's manager signs",
      section: signing,
    },
  ],
})
