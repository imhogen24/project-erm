import {
  DRAFTING_EXECUTION,
  draftingPhases,
} from "@/server/drafting/drafting-execution"
import { defineTool } from "@imhogen/engine/tools/define-tool"

const projectPeople = { from: "project" } as const

const phaseOptions = ["Pending", "WIP", "Done", "N/A"]

// D6.5.3, Drafting Execution Engine, Workbook 6 Tier 1, in the Drafting
// folder. It opens once D6.5.2 locks. The Assigned Engineer tracks every
// D6.5.2 item through the seven drafting phases, with who drafts it, its
// priority and who checks it. The table starts on one row per D6.5.2 item
// (server/drafting/drafting-execution.ts); those rows stay, with their
// Component Name, and the AE may add others. Each row's Overall Status is
// worked out from its phases. The AE submits once every row is Ready for
// QA, which locks it and opens D6.5.4.
export const d653 = defineTool({
  id: DRAFTING_EXECUTION,
  name: "Drafting Execution Engine",
  workbook: "wb06",
  tier: 1,
  locksOnSubmit: true,
  submitWhen: [
    {
      field: "components",
      column: "overallStatus",
      is: "Ready for QA",
      namesRows: true,
      message: "Every component must be Ready for QA",
    },
  ],
  fields: [
    {
      key: "components",
      label: "Drafting execution matrix",
      type: "table",
      required: true,
      startsWithRow: true,
      confirmRemove: true,
      keptRows: { locked: ["componentName"] },
      rowName: { column: "itemId", fallback: "Item ID" },
      section: "1.0 Drafting execution matrix",
      columns: [
        { key: "itemId", label: "Item ID", type: "text", numbered: true },
        {
          key: "componentName",
          label: "Component Name",
          type: "text",
          required: true,
        },
        {
          key: "assignee",
          label: "Assignee",
          type: "select",
          required: true,
          options: [],
          optionsFromPeople: projectPeople,
        },
        {
          key: "priority",
          label: "Priority",
          type: "select",
          required: true,
          options: ["High", "Med", "Low"],
        },
        ...draftingPhases.map(([key, label]) => ({
          key,
          label,
          type: "select" as const,
          required: true,
          options: phaseOptions,
          startsAs: "Pending",
        })),
        {
          key: "overallStatus",
          label: "Overall Status",
          type: "text",
          systemFilled: true,
          computed: {
            statusOf: draftingPhases.map(([key]) => key),
            done: ["Done", "N/A"],
            notStarted: "Pending",
            says: {
              done: "Ready for QA",
              started: "In Progress",
              notStarted: "Not Started",
            },
          },
        },
        {
          key: "qaReviewer",
          label: "QA Reviewer",
          type: "select",
          required: true,
          options: [],
          optionsFromPeople: projectPeople,
        },
      ],
    },
  ],
})
