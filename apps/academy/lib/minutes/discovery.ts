import { minutesForm, ownTable } from "./form"

const outcome = (key: string, label: string) => ({
  key,
  label,
  type: "longText" as const,
  required: true,
  section: "Outcome and next steps",
})

// A talk with the people who have the problem (T1 MIN_DISCOVERY of 00E).
export const discovery = minutesForm({
  code: "MIN_DISCOVERY",
  agenda: {
    table: "discussion",
    minutes: "minutes",
    one: "topic",
    many: "topics",
    shortest: { column: "topic", letters: 3 },
  },
  fields: ownTable({
    key: "discussion",
    label: "Discovery topics",
    id: ["Topic ID", "DSC-"],
    columns: [
      { key: "topic", label: "Agenda Topic", type: "text", required: true },
      { key: "minutes", label: "Time (min)", type: "number", required: true },
      {
        key: "statement",
        label: "Direct Stakeholder Statement",
        type: "longText",
        required: true,
      },
      {
        key: "clarification",
        label: "Team Clarification",
        type: "longText",
        required: true,
      },
      {
        key: "scope",
        label: "Scope Boundary & Next Step",
        type: "text",
        required: true,
      },
    ],
  }),
  after: [
    outcome("primaryOutcome", "Primary Outcome"),
    outcome("stakeholderNext", "Stakeholder Next Step"),
    outcome("teamNext", "Student Team Next Step"),
  ],
})
