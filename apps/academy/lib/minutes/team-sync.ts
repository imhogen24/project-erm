import { minutesForm, ownTable } from "./form"

// The team's weekly huddle (T3 MIN_TEAM_SYNC of 00E).
export const teamSync = minutesForm({
  code: "MIN_TEAM_SYNC",
  fields: ownTable({
    key: "workstreams",
    label: "Workstreams",
    id: ["Sync ID", "SYN-"],
    columns: [
      // A student, held by their ID as every person is.
      {
        key: "member",
        label: "Workstream / Member",
        type: "text",
        required: true,
      },
      {
        key: "completed",
        label: "Completed Since Last Sync",
        type: "longText",
        required: true,
      },
      {
        key: "blocker",
        label: "Active Blocker / Risk",
        type: "longText",
        required: true,
      },
      { key: "reference", label: "Cross-Track / Phase Ref", type: "text" },
      {
        key: "syncStatus",
        label: "Sync Status",
        type: "select",
        options: ["On Track", "At Risk", "Blocked"],
        required: true,
      },
    ],
  }),
  totals: [
    ["workstreamCount", "Workstreams"],
    ["blocked", "Blocked"],
    ["syncState", "Status"],
  ],
})
