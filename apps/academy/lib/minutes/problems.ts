import type { JsonObject } from "@imhogen/engine/db/schema"
import type { FieldError } from "@imhogen/engine/records/validate"

import type { Agenda } from "./form"
import { minuteOfDay } from "./meeting-time"
import { textIn, typedRows } from "./rows"
import { agendaMinutes, minutesIn, type Sums } from "./sums"

// What is wrong with a set of minutes beyond its fields' own rules. It shows under the
// field as it is typed, and the draft still saves.

export function isSecureAddress(text: string) {
  return (
    /^https:\/\//i.test(text) &&
    URL.canParse(text) &&
    new URL(text).hostname !== ""
  )
}

const dated = [
  ["parked", "targetDate"],
  ["tasks", "dueDate"],
] as const

function agendaProblems(
  agenda: Agenda,
  values: JsonObject,
  lasts: number
): FieldError[] {
  const { table, minutes: column, shortest } = agenda
  const problems: FieldError[] = []
  const takes = agendaMinutes(agenda, values)

  if (lasts > 0 && takes > lasts) {
    problems.push({
      field: table,
      message: `The agenda takes ${takes} minutes, but the meeting lasts ${lasts}.`,
    })
  }

  for (const { row, index } of typedRows(values, table)) {
    const typed = row[column]

    if (
      typed !== undefined &&
      typed !== null &&
      minutesIn(typed) === undefined
    ) {
      problems.push({
        field: table,
        row: index,
        column,
        message: "Enter whole minutes, 1 or more.",
      })
    }

    const letters = shortest ? textIn(row, shortest.column).trim().length : 0

    if (shortest && letters > 0 && letters < shortest.letters) {
      problems.push({
        field: table,
        row: index,
        column: shortest.column,
        message: `Enter at least ${shortest.letters} characters.`,
      })
    }
  }

  return problems
}

export function minutesProblems(form: Sums, values: JsonObject): FieldError[] {
  const problems: FieldError[] = []
  const start = minuteOfDay(textIn(values, "start").trim())
  const end = minuteOfDay(textIn(values, "end").trim())
  const lasts = start === undefined || end === undefined ? 0 : end - start

  if (start !== undefined && end !== undefined && end <= start) {
    problems.push({
      field: "end",
      message: "The end must be after the start.",
    })
  }

  if (form.agenda) {
    problems.push(...agendaProblems(form.agenda, values, lasts))
  }

  const recording = textIn(values, "recordingLink").trim()

  if (recording !== "" && !isSecureAddress(recording)) {
    problems.push({
      field: "recordingLink",
      message: "Enter a web address that starts with https://.",
    })
  }

  if (recording !== "" && values.recordingAgreed !== true) {
    problems.push({
      field: "recordingAgreed",
      message: "Everyone must agree before a recording is linked.",
    })
  }

  const day = textIn(values, "date").trim()

  for (const [of, on] of dated) {
    for (const { row, index } of typedRows(values, of)) {
      const due = textIn(row, on)

      if (day !== "" && due !== "" && due < day) {
        problems.push({
          field: of,
          row: index,
          column: on,
          message: "The date cannot be before the meeting.",
        })
      }
    }
  }

  return problems
}
