import { defineTool } from "@/server/tools/define-tool"
import {
  OPERATOR_TRAINING,
  YES,
  trainingModules,
  yesNo,
} from "@/lib/operator-training"

const metadata = "1.0 Training metadata"

const scheduling = "3.0 Scheduling authorization"

// D12.1, Operator Training Syllabus & Schedule, Workbook 12 on both tiers. It
// opens when both D10.6 and D11.5 are locked. The Field Engineer plans the
// training modules and date, confirms the client agreed and their operators are
// free, and submits. The Project Manager signs, which approves and locks it and
// opens D12.2.
export const d121 = defineTool({
  id: OPERATOR_TRAINING,
  name: "Operator Training Syllabus & Schedule",
  workbook: "wb12",
  tier: "both",
  signInTurn: { order: ["pmSignature"], approves: "pmSignature" },
  submitWhen: [
    {
      field: "clientAgreed",
      is: YES,
      message: "Confirm the client has agreed to this syllabus",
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
      key: "clientSiteLocation",
      label: "Client Site Location",
      type: "text",
      required: true,
      section: metadata,
    },
    {
      key: "referenceUserManual",
      label: "Reference User Manual",
      type: "pdfPreview",
      section: metadata,
      source: { tool: "D10.2" },
    },
    {
      key: "targetAudience",
      label: "Target Audience",
      type: "text",
      required: true,
      section: metadata,
    },
    {
      key: "modules",
      label: "2.0 Training modules & curriculum",
      type: "table",
      required: true,
      fixedRows: trainingModules.map((module) => ({
        moduleName: module.moduleName,
      })),
      columns: [
        { key: "sn", label: "SN", type: "text", numbered: "2" },
        {
          key: "moduleName",
          label: "Module Name",
          type: "text",
          required: true,
        },
        {
          key: "keyTopics",
          label: "Key Topics to Cover (From User Manual)",
          type: "text",
          required: true,
        },
        {
          key: "estimatedDuration",
          label: "Estimated Duration",
          type: "text",
          required: true,
        },
        {
          key: "preparationRequired",
          label: "Preparation Required",
          type: "text",
          required: true,
        },
      ],
    },
    {
      key: "clientAgreed",
      label:
        "Has the client formally agreed to this syllabus and confirmed the availability of their operators?",
      type: "select",
      required: true,
      options: yesNo,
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
      systemNote: "Filled in when the PM signs",
      section: scheduling,
    },
  ],
})
