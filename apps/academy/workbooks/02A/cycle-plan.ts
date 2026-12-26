import { defineTool } from "@imhogen/engine/tools/define-tool"

import { studentRoles } from "@/db/schema"
import { roleTitle } from "@/lib/role-names"

import { cycles } from "./fixed-rows"
import { CYCLE_PLAN } from "@/lib/tool-id"

const total = (key: string, label: string) => ({
  key,
  label,
  type: "number" as const,
  systemFilled: true,
  section: "Totals",
})

// P2.2: which weeks and hours each part of the project takes. A new one starts
// with the weeks of the agreed calendar (server/phases/starting-values.ts). The
// totals and what is wrong with the weeks are in lib/cycle-plan.ts.
export const cyclePlan = defineTool({
  id: CYCLE_PLAN,
  name: "Cycle Execution Plan",
  workbook: "02A",
  tier: "both",
  fields: [
    {
      key: "cycles",
      label: "Academic phase & sprint schedule",
      type: "table",
      required: true,
      onlyFixedRows: true,
      fixedRows: cycles.map(({ cycle, scope, exitGate }) => ({
        cycle,
        scope,
        exitGate,
      })),
      columns: [
        { key: "cycle", label: "Phase (CATK)", type: "text" },
        {
          key: "scope",
          label: "Academy Phase & Deliverable Scope",
          type: "text",
        },
        {
          key: "startWeek",
          label: "Start Week",
          type: "number",
          required: true,
        },
        { key: "endWeek", label: "End Week", type: "number", required: true },
        {
          key: "duration",
          label: "Duration (Wks)",
          type: "number",
          systemFilled: true,
          computed: { countedFrom: "startWeek", to: "endWeek" },
        },
        {
          key: "hours",
          label: "Est. Student Hrs",
          type: "number",
          positive: true,
          required: true,
        },
        {
          key: "leadRole",
          label: "Lead Role",
          type: "select",
          multiple: true,
          options: [...studentRoles],
          optionNames: Object.fromEntries(
            studentRoles.map((role) => [role, roleTitle(role)])
          ),
          required: true,
        },
        { key: "exitGate", label: "Exit Gate", type: "text" },
      ],
    },
    total("firstWeek", "First week"),
    total("lastWeek", "Last week"),
    total("totalWeeks", "Total weeks"),
    total("totalHours", "Total student hours"),
  ],
})
