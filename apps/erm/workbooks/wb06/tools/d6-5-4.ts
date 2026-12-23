import { defineTool } from "@imhogen/engine/tools/define-tool"

// D6.5.4, Final QA & Drawing Review, Workbook 6 Tier 1, the last tool of
// the Drafting folder. It opens once D6.5.3 locks. The Lead Draftsman logs
// each check of a drawing as Pass or Fail, with the errors found and the
// fix needed, and tracks each issue until it is Closed. A Pass starts
// Closed and a Fail Pending Fix. Each row is signed with the initials of
// whoever logged it. The LD submits once no Fail is still Pending Fix; the
// HE approves, which locks it and opens D6.1, or sends it back. The matrix
// gives the LE RA too, but only the HE approves.
export const d654 = defineTool({
  id: "D6.5.4",
  name: "Final QA & Drawing Review",
  workbook: "wb06",
  tier: 1,
  approvers: ["HE"],
  submitWhen: [
    {
      field: "checks",
      noRow: { assessment: "Fail", issueStatus: "Pending Fix" },
      namedBy: ["drawing", "focusArea"],
      message: "Still Pending Fix",
    },
  ],
  fields: [
    {
      key: "checks",
      label: "QA & internal review log",
      type: "table",
      required: true,
      startsWithRow: true,
      confirmRemove: true,
      section: "1.0 QA & internal review log",
      columns: [
        {
          key: "reviewDate",
          label: "Review Date",
          type: "date",
          required: true,
          startsToday: true,
        },
        {
          key: "drawing",
          label: "Dwg/Cmpt name",
          type: "select",
          required: true,
          options: [],
          optionsFrom: {
            tool: "D6.5.3",
            field: "components",
            column: "componentName",
          },
        },
        {
          key: "focusArea",
          label: "Focus Area Checked",
          type: "select",
          required: true,
          options: [
            "1. View Arrangements",
            "2. Dimensional Accuracy",
            "3. Technical Notes",
            "4. Styling & Format",
            "5. Title Block",
          ],
        },
        {
          key: "assessment",
          label: "QA Ass'mt (Pass/Fail)",
          type: "select",
          required: true,
          options: ["Pass", "Fail"],
          tones: { Pass: "good", Fail: "bad" },
        },
        {
          key: "errors",
          label: "Identified Errors / Notes",
          type: "longText",
          required: true,
        },
        {
          key: "action",
          label: "Draftsman Action Required",
          type: "longText",
          required: true,
        },
        {
          key: "issueStatus",
          label: "Issue Status",
          type: "select",
          required: true,
          options: ["Pending Fix", "Closed"],
          startsFrom: {
            column: "assessment",
            take: { map: { Pass: "Closed", Fail: "Pending Fix" } },
          },
        },
        {
          key: "auditor",
          label: "Auditor Sign-off",
          type: "text",
          systemFilled: true,
          loggedBy: "initials",
        },
      ],
    },
  ],
})
