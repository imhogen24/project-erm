import {
  defineTool,
  type ToolDefinition,
  type ToolInput,
} from "@imhogen/engine/tools/define-tool"

import {
  attendances,
  itemPriorities,
  itemStatuses,
  type MinutesFormCode,
} from "@/db/minutes-lists"
import { lastNumber, totalInWords } from "@/workbooks/totals"

import { formNames } from "./form-names"

// A form of meeting minutes, as data. Every form has the same parts, and between the
// attendance and the decisions one part of its own. How to add one is in
// docs/ACADEMY_STUDIOS/_.md.

// The table of the form's own part that the meeting's time is spent on: the column with
// each row's minutes, and what its rows are called.
export type Agenda = {
  table: string
  minutes: string
  one: string
  many: string
  // The column whose text needs a few letters at least.
  shortest?: { column: string; letters: number }
}

export type MinutesForm = {
  code: MinutesFormCode
  name: string
  // Its fields, drawn and checked as a screen's are. It is no tool and is never
  // registered: a registered one would be a screen of the phase.
  definition: ToolDefinition
  // The keys of its own part, which are kept together.
  own: string[]
  // Left out of a form whose rows take no time.
  agenda?: Agenda
}

type Fields = ToolInput["fields"]

type Columns = Extract<Fields[number], { type: "table" }>["columns"]

type Total = [key: string, label: string]

const totals = (section: string, fields: Total[]) =>
  fields.map(([key, label]) => ({ ...totalInWords(key, label), section }))

// The ID the server gives each row, such as DEC-01.
export const givenId = (label: string, prefix: string, keptIn: string) => ({
  key: "id",
  label,
  type: "text" as const,
  numbered: { prefix, digits: 2, keptIn },
})

// The table a form has in place of the working notes. It starts with an empty row, and
// asks before one is removed.
export const ownTable = ({
  key,
  label,
  id: [idLabel, prefix],
  columns,
}: {
  key: string
  label: string
  id: [label: string, prefix: string]
  columns: Columns
}): Fields => [
  {
    key,
    label,
    type: "table",
    required: true,
    startsWithRow: true,
    blankRowsIgnored: true,
    confirmRemove: true,
    columns: [givenId(idLabel, prefix, "lastRow"), ...columns],
  },
  lastNumber("lastRow"),
]

const status = {
  key: "status",
  label: "Status",
  type: "select" as const,
  options: [...itemStatuses],
  startsAs: "Open",
  required: true,
}

const inMeeting: Fields = [
  { key: "title", label: "Title", type: "text", required: true },
  { key: "date", label: "Date", type: "date", required: true },
  { key: "start", label: "Start", type: "time", required: true },
  { key: "end", label: "End", type: "time", required: true },
  // A zone, a person and a linked record are held as text: the panel draws the list,
  // and the server knows who and what may be picked.
  { key: "zone", label: "Time zone", type: "text", required: true },
  { key: "facilitator", label: "Facilitator", type: "text", required: true },
  { key: "noteTaker", label: "Note taker", type: "text", required: true },
  { key: "recordingLink", label: "Recording link", type: "text" },
  {
    key: "recordingAgreed",
    label: "Everyone agreed to the recording",
    type: "boolean",
  },
]

const meeting = inMeeting.map((field) => ({ ...field, section: "Meeting" }))

const attendance: Fields = [
  {
    key: "attendance",
    label: "Attendance",
    type: "table",
    blankRowsIgnored: true,
    columns: [
      { key: "name", label: "Name", type: "text", required: true },
      { key: "role", label: "Role", type: "text", required: true },
      {
        key: "attendance",
        label: "Attendance",
        type: "select",
        options: [...attendances],
        required: true,
      },
      { key: "notes", label: "Notes", type: "text" },
    ],
  },
  ...totals("Attendance totals", [
    ["present", "Present"],
    ["presentRate", "Attendance rate"],
    ["quorum", "Quorum"],
  ]),
]

const shared: Fields = [
  {
    key: "decisions",
    label: "Decisions",
    type: "table",
    blankRowsIgnored: true,
    confirmRemove: true,
    columns: [
      givenId("Decision ID", "DEC-", "lastDecision"),
      { key: "decision", label: "Decision", type: "longText", required: true },
      { key: "why", label: "Why", type: "longText", required: true },
      { key: "link", label: "Linked Record ID", type: "text" },
    ],
  },
  lastNumber("lastDecision"),
  {
    key: "parked",
    label: "Parking lot",
    type: "table",
    blankRowsIgnored: true,
    confirmRemove: true,
    columns: [
      givenId("Lot ID", "PRK-", "lastParked"),
      {
        key: "topic",
        label: "Parked / Out-of-Scope Topic",
        type: "longText",
        required: true,
      },
      {
        key: "reason",
        label: "Reason Parked / Unblocking Step",
        type: "longText",
        required: true,
      },
      { key: "owner", label: "Owner", type: "text", required: true },
      { key: "targetDate", label: "Target Date", type: "date", required: true },
      status,
    ],
  },
  lastNumber("lastParked"),
  {
    key: "tasks",
    label: "Tasks",
    type: "table",
    blankRowsIgnored: true,
    confirmRemove: true,
    columns: [
      givenId("Action ID", "ACT-", "lastTask"),
      {
        key: "action",
        label: "Action Description",
        type: "longText",
        required: true,
      },
      { key: "link", label: "Linked Record ID", type: "text" },
      { key: "assignee", label: "Assignee", type: "text", required: true },
      { key: "dueDate", label: "Due Date", type: "date", required: true },
      {
        key: "priority",
        label: "Priority",
        type: "select",
        options: [...itemPriorities],
        required: true,
      },
      status,
    ],
  },
  lastNumber("lastTask"),
  ...totals("Task totals", [
    ["resolved", "Resolved"],
    ["openHigh", "Open with high priority"],
    ["closing", "Closing"],
  ]),
]

// The tables that have a column with this key, such as `link`.
export const tablesWith = (
  form: Pick<MinutesForm, "definition">,
  column: string
) =>
  form.definition.fields.flatMap((field) =>
    field.type === "table" && field.columns.some(({ key }) => key === column)
      ? [field.key]
      : []
  )

// The tables whose rows link to a record.
export const linkColumns = (form: Pick<MinutesForm, "definition">) =>
  tablesWith(form, "link")

const agendaTotals: Total[] = [
  ["topics", "Topics"],
  ["agendaTime", "Total time"],
  ["agendaState", "Status"],
]

// A whole form, from the part that only it has: a table first, then what it adds up to
// (form-sums.ts), then the fields after it.
export function minutesForm({
  code,
  fields,
  after = [],
  agenda,
  totals: shown = agendaTotals,
}: {
  code: MinutesFormCode
  fields: Fields
  after?: Fields
  agenda?: Agenda
  totals?: Total[]
}): MinutesForm {
  const name = formNames[code]

  const definition = defineTool({
    id: code,
    name,
    // It is in no workbook.
    workbook: "minutes",
    withoutSubmit: true,
    fields: [
      ...meeting,
      ...attendance,
      ...fields,
      ...totals(`${fields[0]!.label} totals`, shown),
      ...after,
      ...shared,
    ],
  })

  return {
    code,
    name,
    definition,
    own: [...fields, ...after].map(({ key }) => key),
    agenda,
  }
}
