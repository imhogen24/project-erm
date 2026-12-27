import { roleTitle } from "@/lib/role-names"

import { minutesForm, ownTable } from "./form"

const roles = ["PL", "DE", "AN", "CA", "TE", "SUP"] as const

// The start of a cycle of work, with everyone there (T2 MIN_KICKOFF of 00E).
export const kickoff = minutesForm({
  code: "MIN_KICKOFF",
  fields: ownTable({
    key: "goals",
    label: "Sprint goals",
    id: ["Kick ID", "KCK-"],
    columns: [
      { key: "goal", label: "Sprint Cycle Goal", type: "text", required: true },
      // Held as its ID. The panel draws the list, and the server knows the route's. A
      // long text, so the column has room for the title.
      { key: "issue", label: "Issue ID", type: "longText", required: true },
      {
        key: "roles",
        label: "Assigned Role",
        type: "select",
        multiple: true,
        options: [...roles],
        optionNames: Object.fromEntries(
          roles.map((role) => [role, roleTitle(role)])
        ),
        required: true,
      },
      {
        key: "unblocker",
        label: "Day-1 Unblocker / Decision Agreed",
        type: "longText",
        required: true,
      },
      {
        key: "clear",
        label: "Objectives Clear?",
        type: "select",
        options: ["Yes", "No"],
        required: true,
      },
    ],
  }),
  totals: [
    ["goalsClear", "Clear goals"],
    ["sprintState", "Status"],
  ],
})
