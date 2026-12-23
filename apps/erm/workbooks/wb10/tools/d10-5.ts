import { LESSONS_LEARNED, YES, staffRoles, yesNo } from "@/lib/lessons-learned"
import { defineTool } from "@imhogen/engine/tools/define-tool"

const metadata = "1.0 Post-mortem metadata"

const authorization = "4.0 Knowledge transfer authorization"

// D10.5, R&D Lessons Learned Log, Workbook 10 on both tiers. It opens when
// D10.4 locks. The Project Manager, or CR, records the review: who was
// there, the parts worth reusing with their library numbers, and what went
// wrong. 4.0 answers Yes once every asset is in the Standard Parts Library;
// either table may be empty. The Head of Engineering signs, which approves
// and locks it and opens D10.6.
export const d105 = defineTool({
  id: LESSONS_LEARNED,
  name: "R&D Lessons Learned Log",
  workbook: "wb10",
  tier: "both",
  signInTurn: { order: ["heSignature"], approves: "heSignature" },
  submitWhen: [
    {
      field: "assets",
      column: "saved",
      is: YES,
      orNoRows: true,
      namesRows: true,
      message: "Every asset must be saved to the library",
    },
    {
      field: "transferred",
      is: YES,
      message: "Answer Yes once the assets are in the Standard Parts Library",
    },
  ],
  fields: [
    {
      key: "leadEngineer",
      label: "Lead Engineer",
      type: "select",
      required: true,
      options: [],
      optionsFromPeople: { from: "staff", roles: ["LE"] },
      section: metadata,
    },
    {
      key: "reviewDate",
      label: "Review Date",
      type: "date",
      required: true,
      notFuture: true,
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
      key: "teamMembers",
      label: "Team Members Present",
      type: "select",
      required: true,
      multiple: true,
      options: [],
      optionsFromPeople: { from: "staff", roles: staffRoles },
      section: metadata,
    },
    {
      key: "assets",
      label: "2.0 Reusable asset extraction",
      type: "table",
      confirmRemove: true,
      rowName: { column: "sn", fallback: "Asset" },
      columns: [
        { key: "sn", label: "SN", type: "text", numbered: "2" },
        {
          key: "component",
          label: "Component / Sub-Assembly Description",
          type: "text",
          required: true,
        },
        {
          key: "reason",
          label: "Why is it highly reusable?",
          type: "longText",
          required: true,
        },
        {
          key: "partNumber",
          label: "New Internal Library Part #",
          type: "text",
          required: true,
          unique: true,
        },
        {
          key: "saved",
          label: "Extracted & Saved to Library?",
          type: "select",
          options: yesNo,
          required: true,
        },
      ],
    },
    {
      key: "failures",
      label: "3.0 Process failures & bottlenecks",
      type: "table",
      confirmRemove: true,
      rowName: { column: "sn", fallback: "Failure" },
      columns: [
        { key: "sn", label: "SN", type: "text", numbered: "3" },
        {
          key: "wentWrong",
          label: "What went wrong during Design/Fabrication?",
          type: "longText",
          required: true,
        },
        {
          key: "rootCause",
          label: "Root Cause",
          type: "longText",
          required: true,
        },
        {
          key: "improvement",
          label: "Proposed Process Improvement for Next Project",
          type: "longText",
          required: true,
        },
      ],
    },
    {
      key: "transferred",
      label:
        "Have the extracted assets been successfully added to the IMHOGEN Standard Parts Library?",
      type: "select",
      options: yesNo,
      required: true,
      section: authorization,
    },
    {
      key: "heSignature",
      label: "Head of R&D Signature",
      type: "signature",
      signedBy: ["HE"],
      section: authorization,
    },
    {
      key: "signedDate",
      label: "Date",
      type: "date",
      systemFilled: true,
      systemNote: "Filled in when the Head of Engineering signs",
      section: authorization,
    },
  ],
})
