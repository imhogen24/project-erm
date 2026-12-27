import { signOffs } from "@/db/minutes-lists"

import { minutesForm, ownTable } from "./form"
import { PENDING, SIGN_OFF, SIGNED_TABLE } from "./sign-off"

// The supervisor's questions on the thesis and the team's answers
// (T5 MIN_SUPERVISOR_DEFENSE of 00E). The last column is the supervisor's alone
// (sign-off.ts).
export const defense = minutesForm({
  code: "MIN_SUPERVISOR_DEFENSE",
  fields: ownTable({
    key: SIGNED_TABLE,
    label: "Critique and defense",
    id: ["Def ID", "DEF-"],
    columns: [
      {
        key: "chapter",
        label: "Chapter / Deliverable Ref",
        type: "text",
        required: true,
      },
      {
        key: "question",
        label: "Supervisor Critique / Defense Q&A",
        type: "longText",
        required: true,
      },
      {
        key: "response",
        label: "Student Team Response / Evidence",
        type: "longText",
        required: true,
      },
      {
        key: "revision",
        label: "Revision Req?",
        type: "select",
        options: ["Yes", "No"],
        required: true,
      },
      {
        key: SIGN_OFF,
        label: "Supervisor Sign-Off",
        type: "select",
        options: [...signOffs],
        startsAs: PENDING,
        required: true,
      },
    ],
  }),
  totals: [
    ["questionCount", "Questions"],
    ["revisions", "Revisions"],
    ["defenseState", "Status"],
  ],
})
