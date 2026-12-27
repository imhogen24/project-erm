import { lastNumber } from "@/workbooks/totals"

import { givenId, minutesForm } from "./form"

// A blank page for any meeting (T6 MIN_BLANK_PAD of 00E).
export const blankPage = minutesForm({
  code: "MIN_BLANK_PAD",
  name: "Blank page",
  agenda: { table: "notes", minutes: "minutes", one: "topic", many: "topics" },
  fields: [
    {
      key: "notes",
      label: "Working notes",
      type: "table",
      required: true,
      startsWithRow: true,
      blankRowsIgnored: true,
      confirmRemove: true,
      columns: [
        givenId("Note ID", "PAD-", "lastNote"),
        {
          key: "topic",
          label: "Working Topic",
          type: "text",
          required: true,
        },
        { key: "minutes", label: "Time (min)", type: "number" },
        {
          key: "notes",
          label: "Discussion Notes",
          type: "longText",
          required: true,
        },
        {
          key: "followUp",
          label: "Decision / Follow-Up",
          type: "longText",
        },
        { key: "link", label: "Linked Ref", type: "text" },
      ],
    },
    lastNumber("lastNote"),
  ],
})
