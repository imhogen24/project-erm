import { TECHNICAL_AUTHORING } from "@/lib/technical-authoring"
import {
  TRAINING_SYLLABUS,
  YES,
  trainingModules,
  yesNo,
} from "@/lib/training-syllabus"
import { defineTool } from "@imhogen/engine/tools/define-tool"

const metadata = "1.0 Training metadata"

const scheduling = "3.0 Scheduling authorization"

// D12.1, Operator Training Syllabus & Schedule (Workbook 12, both tiers),
// its first tool: open once both D10.6 and D11.5 lock. The Field Engineer,
// as lead trainer, sets the date, the audience and the modules, each with
// its key topics from the user manual (D10.2), confirms the client agreed
// and submits. The Project Manager signs, which approves and locks it and
// tells the client when the training is (server/support/training-syllabus.ts).
export const trainingSyllabus = defineTool({
  id: TRAINING_SYLLABUS,
  name: "Operator Training Syllabus & Schedule",
  workbook: "wb12",
  tier: "both",
  signInTurn: { order: ["pmSignature"], approves: "pmSignature" },
  submitWhen: [
    {
      field: "clientAgreed",
      is: YES,
      message:
        "Answer Yes once the client has agreed to the syllabus and their operators are free",
    },
  ],
  announcesOnLock: [
    {
      notifies: ["Client"],
      message:
        "Your operators' training is on [scheduledDate]. The syllabus is on your dashboard.",
    },
  ],
  fields: [
    {
      key: "leadTrainer",
      label: "Lead Trainer (IMHOGEN)",
      type: "select",
      required: true,
      options: [],
      optionsFromPeople: { from: "staff", roles: ["LFE"] },
      section: metadata,
    },
    {
      key: "scheduledDate",
      label: "Scheduled Date",
      type: "date",
      required: true,
      notPast: true,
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
      key: "siteLocation",
      label: "Client Site Location",
      type: "text",
      required: true,
      section: metadata,
    },
    {
      key: "userManual",
      label: "Reference User Manual",
      type: "pdfPreview",
      source: { tool: TECHNICAL_AUTHORING },
      section: metadata,
    },
    {
      key: "audience",
      label: "Target Audience",
      type: "text",
      required: true,
      placeholder: "Machine Operators & Floor Managers",
      section: metadata,
    },
    {
      key: "modules",
      label: "2.0 Training modules & curriculum",
      type: "table",
      required: true,
      fixedRows: trainingModules.map(({ module }) => ({ module })),
      columns: [
        { key: "sn", label: "SN", type: "text", numbered: "2" },
        {
          key: "module",
          label: "Module Name",
          type: "text",
          required: true,
        },
        {
          key: "topics",
          label: "Key Topics to Cover (From User Manual)",
          type: "text",
          required: true,
        },
        {
          key: "duration",
          label: "Estimated Duration",
          type: "text",
          required: true,
          placeholders: ["30 Mins", "45 Mins", "60 Mins", "30 Mins"],
        },
        {
          key: "preparation",
          label: "Preparation Required",
          type: "text",
          required: true,
          placeholders: [
            "Ensure machine is powered off",
            "None",
            "Require client to provide sample raw materials",
            "Have grease gun and rags ready",
          ],
        },
      ],
    },
    {
      key: "clientAgreed",
      label:
        "Has the client formally agreed to this syllabus and confirmed the availability of their operators?",
      type: "select",
      options: yesNo,
      required: true,
      section: scheduling,
    },
    {
      key: "pmSignature",
      label: "Project Manager Signature",
      type: "signature",
      signedBy: ["PM"],
      section: scheduling,
    },
    {
      key: "signedDate",
      label: "Date",
      type: "date",
      systemFilled: true,
      systemNote: "Filled in when the Project Manager signs",
      section: scheduling,
    },
  ],
})
