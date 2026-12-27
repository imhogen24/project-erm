import type { JsonObject } from "@imhogen/engine/db/schema"
import type { FieldError } from "@imhogen/engine/records/validate"

import type { ServiceTrack } from "@/db/schema"
import { tableOf } from "@/lib/gate"
import { tablesWith, type MinutesForm } from "@/lib/minutes/form"
import { issuesFor } from "@/lib/minutes/issues"
import { memberKey } from "@/lib/minutes/record-link"
import { textIn } from "@/lib/minutes/rows"

import { memberLabel, type MinutesPeople } from "./minutes-people"

// The picks only some forms have: a student in a huddle and an issue in a kick-off.

type Before = {
  // The answers as they were saved, and the names kept with them.
  answers: JsonObject
  names: Record<string, string>
}

// The cells of a column whose pick may not be made now. A row keeps the pick it has,
// though its student left or its issue is on the route no more.
const wrongPicks = (
  form: MinutesForm,
  {
    column,
    values,
    before,
    message,
  }: {
    column: string
    values: JsonObject
    before: Before
    message: string
  },
  isListed: (pick: string) => boolean
): FieldError[] =>
  tablesWith(form, column).flatMap((field) => {
    const were = tableOf(before.answers, field)

    return tableOf(values, field).flatMap((row, index) => {
      const pick = textIn(row, column)

      return pick === "" ||
        isListed(pick) ||
        were.some((each) => each.id === row.id && each[column] === pick)
        ? []
        : [{ field, row: index, column, message }]
    })
  })

export function checkedPicks(
  form: MinutesForm,
  values: JsonObject,
  before: Before,
  {
    students,
    track,
  }: { students: MinutesPeople["students"]; track: ServiceTrack }
) {
  const listed = new Set(issuesFor(track, null).map(({ id }) => id))

  const problems = [
    ...wrongPicks(
      form,
      {
        column: "member",
        values,
        before,
        message: "Pick someone from the list.",
      },
      (pick) => students.some(({ id }) => id === pick)
    ),
    ...wrongPicks(
      form,
      {
        column: "issue",
        values,
        before,
        message: "Pick an issue from the list.",
      },
      (pick) => listed.has(pick)
    ),
  ]

  // The name and role each student had when they were picked.
  const names = Object.fromEntries(
    tablesWith(form, "member")
      .flatMap((table) => tableOf(values, table))
      .flatMap((row) => {
        const id = textIn(row, "member")
        const student = students.find((each) => each.id === id)

        const name =
          before.names[memberKey(id)] ?? (student && memberLabel(student))

        return name === undefined ? [] : [[memberKey(id), name]]
      })
  )

  return { problems, names }
}
