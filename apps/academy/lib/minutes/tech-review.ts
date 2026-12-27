import { minutesForm, ownTable } from "./form"

// A review of the work before a phase is approved (T4 MIN_TECH_REVIEW of 00E).
export const techReview = minutesForm({
  code: "MIN_TECH_REVIEW",
  agenda: { table: "items", minutes: "minutes", one: "item", many: "items" },
  fields: ownTable({
    key: "items",
    label: "Review items",
    id: ["Rev ID", "REV-"],
    columns: [
      {
        key: "item",
        label: "Goal-Oriented Agenda Item",
        type: "text",
        required: true,
      },
      { key: "minutes", label: "Time (min)", type: "number", required: true },
      {
        key: "evidence",
        label: "Discussion High Points & Evidence",
        type: "longText",
        required: true,
      },
      {
        key: "decision",
        label: "Binding Decision / Unblocking Step",
        type: "longText",
        required: true,
      },
      { key: "link", label: "Linked Record ID", type: "text", required: true },
      {
        key: "gateStatus",
        label: "Gate Status",
        type: "select",
        options: ["Pass", "Action Req", "Blocked"],
        required: true,
      },
    ],
  }),
  totals: [
    ["topics", "Items"],
    ["agendaTime", "Total time"],
    ["passes", "Passed"],
    ["reviewState", "Status"],
  ],
})
