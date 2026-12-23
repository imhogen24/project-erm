import {
  MDS_1_1,
  YES,
  channels,
  contentCertification,
  inputOutputRows,
  processMilestones,
  yesNo,
} from "@/lib/content-feed"
import { defineTool } from "@imhogen/engine/tools/define-tool"

const inputs = "1.0 Inputs and outputs"

const story = '2.0 Marketing angle: the "process" story'

const approval = "4.0 Approval & hub transmittal"

// MDS.1.1, Content Feed Tool (Workbook 13, both tiers): opens when D12.4
// locks. The Marketing Hub writes the problem-to-solution story backed by
// project records and submits. The Lead Engineer signs to certify accuracy
// and confidentiality clearance (approval), then the Marketing Hub signs the
// acknowledgment which locks it.
export const contentFeed = defineTool({
  id: MDS_1_1,
  name: "Content Feed Tool",
  workbook: "wb13",
  tier: "both",
  signInTurn: {
    order: ["rdLeadSignature", "mktSignature"],
    approves: "mktSignature",
  },
  submitWhen: [
    {
      field: "channels",
      column: "selection",
      some: YES,
      message: "Select at least one channel (Yes) before submitting",
    },
  ],
  announcesOnSubmit: {
    notifies: ["LE"],
    message: "MDS.1.1 content is ready for your R&D Lead review and signature.",
  },
  announcesOnLock: {
    notifies: ["MKT"],
    message:
      "MDS.1.1 was signed by the R&D Lead. Please sign the Marketing Hub acknowledgment.",
  },
  fields: [
    {
      key: "inputsNote",
      label: "Inputs and outputs note",
      type: "instruction",
      content:
        "Provide the simplest version of what the client brought in vs. what IMHOGEN delivered.",
      section: inputs,
    },
    {
      key: "inputsOutputs",
      label: "1.0 Inputs and outputs",
      type: "table",
      required: true,
      onlyFixedRows: true,
      fixedRows: inputOutputRows.map((row, index) => ({
        sn: `1.${index + 1}`,
        category: row.category,
      })),
      columns: [
        { key: "sn", label: "SN", type: "text" },
        { key: "category", label: "Category", type: "text", required: true },
        {
          key: "clientInput",
          label: "Client Input (The Problem)",
          type: "text",
          required: true,
        },
        {
          key: "output",
          label: "IMHOGEN Output (The Solution)",
          type: "text",
          required: true,
        },
        {
          key: "impact",
          label: "Impact / Benefit",
          type: "text",
          required: true,
        },
      ],
    },
    {
      key: "storyNote",
      label: "Process story note",
      type: "instruction",
      content:
        "Explain the journey. Which IMHOGEN QMS stages should the client see to trust us?",
      section: story,
    },
    {
      key: "processStory",
      label: '2.0 Marketing angle: the "process" story',
      type: "table",
      required: true,
      fixedRows: processMilestones.map((milestone) => ({
        processMilestone: milestone,
      })),
      columns: [
        { key: "sn", label: "SN", type: "text", numbered: "2" },
        {
          key: "processMilestone",
          label: "Process Milestone",
          type: "text",
          required: true,
        },
        {
          key: "whatWeDid",
          label: "What we did (Simple Terms)",
          type: "text",
          required: true,
        },
        {
          key: "reference",
          label: "Reference Photo/Render ID",
          type: "text",
          rowPreviews: ["D6.8", "D8.6", "D9.4"],
        },
        {
          key: "proof",
          label: "Proof of Quality",
          type: "text",
          rowPreviews: ["P4.1a", "D8.5", "D9.4"],
        },
      ],
    },
    {
      key: "channels",
      label: "3.0 Call to action & channel mapping",
      type: "table",
      required: true,
      onlyFixedRows: true,
      fixedRows: channels.map((row) => ({
        targetChannel: row.channel,
        message: row.message,
        objective: row.objective,
      })),
      columns: [
        {
          key: "selection",
          label: "Selection",
          type: "select",
          required: true,
          options: yesNo,
        },
        {
          key: "targetChannel",
          label: "Target Channel",
          type: "text",
          required: true,
        },
        {
          key: "message",
          label: "Specific Link / Message",
          type: "text",
          requiredWhen: {
            column: "selection",
            is: YES,
            message: "Enter the link/message for a selected channel",
          },
        },
        {
          key: "objective",
          label: "Marketing Objective",
          type: "text",
          required: true,
        },
      ],
    },
    {
      key: "certification",
      label: "Certification",
      type: "instruction",
      content: contentCertification,
      section: approval,
    },
    {
      key: "rdLeadSignature",
      label: "R&D Lead Signature",
      type: "signature",
      signedBy: ["LE"],
      section: approval,
    },
    {
      key: "rdLeadSignedDate",
      label: "Date",
      type: "date",
      systemFilled: true,
      systemNote: "Filled in when the R&D Lead signs",
      section: approval,
    },
    {
      key: "mktSignature",
      label: "Marketing Hub Acknowledgment",
      type: "signature",
      signedBy: ["MKT"],
      section: approval,
    },
    {
      key: "mktSignedDate",
      label: "Date",
      type: "date",
      systemFilled: true,
      systemNote: "Filled in when Marketing Hub signs",
      section: approval,
    },
  ],
})
