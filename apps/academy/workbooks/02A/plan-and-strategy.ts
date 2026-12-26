import { defineTool } from "@imhogen/engine/tools/define-tool"

import { studentRoles } from "@/db/schema"
import { roleTitle } from "@/lib/role-names"

import { DONE, ON_APPROVAL, planSteps, teamSteps } from "./fixed-rows"
import { PLAN_AND_STRATEGY } from "@/lib/tool-id"

const statuses = ["Not Started", "In Progress", DONE]

// P2.1: the eight planning steps. No student records an approval here, so the
// sheet's "Approved" is Done, and the owner and status of the supervisor's own
// step, P2.8, are fixed.
export const planAndStrategy = defineTool({
  id: PLAN_AND_STRATEGY,
  name: "Plan & Strategy",
  workbook: "02A",
  tier: "both",
  fields: [
    {
      key: "steps",
      label: "Design planning & strategy steps",
      type: "table",
      required: true,
      onlyFixedRows: true,
      fixedRows: planSteps.map((step) => ({ ...step })),
      columns: [
        { key: "step", label: "Step ID", type: "text" },
        { key: "process", label: "Process Step", type: "text" },
        {
          key: "description",
          label: "Academic Execution Description",
          type: "longText",
          required: true,
        },
        { key: "output", label: "Key Output", type: "text", required: true },
        {
          key: "owner",
          label: "Owner Role",
          type: "select",
          multiple: true,
          options: [...studentRoles, "SUP"],
          systemOptions: ["SUP"],
          optionNames: Object.fromEntries(
            studentRoles.map((role) => [role, roleTitle(role)])
          ),
          required: true,
        },
        { key: "approver", label: "Approver", type: "text" },
        {
          key: "status",
          label: "Status",
          type: "select",
          options: [...statuses, ON_APPROVAL],
          systemOptions: [ON_APPROVAL],
          // So the list of a step the team does never shows the fixed one.
          rowOptions: teamSteps.map(() => statuses),
          startsAs: "Not Started",
          required: true,
        },
      ],
    },
  ],
})
