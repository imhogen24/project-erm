import type { JsonObject } from "@imhogen/engine/db/schema"
import { isUuid } from "@imhogen/engine/fields/is-uuid"
import type { FieldError } from "@imhogen/engine/records/validate"
import { z } from "zod"

import type { MinutesForm } from "./form"
import { minutesProblems } from "./problems"
import { textIn, typedRows } from "./rows"
import { SIGN_OFF } from "./sign-off"

// Whether a draft can be finalized: every answer it needs is there, and nothing is wrong
// with what is. The page asks this again as people type once they pressed Finalize, so a
// message goes with its mistake, and the server asks it before it locks anything.

export const FILL_IN_FIRST = "Fill in what is marked first."

const REQUIRED = "Required"

type Definition = Pick<MinutesForm, "definition">

const nothing = z.union([
  z.undefined(),
  z.null(),
  z.string().trim().length(0),
  z.array(z.json()).length(0),
])

const isEmpty = (value: JsonObject[string] | undefined) =>
  nothing.safeParse(value).success

export function missingAnswers(
  { definition }: Definition,
  values: JsonObject
): FieldError[] {
  return definition.fields.flatMap((field): FieldError[] => {
    if (field.hidden || field.systemFilled) {
      return []
    }

    if (field.type !== "table") {
      return field.required && isEmpty(values[field.key])
        ? [{ field: field.key, message: REQUIRED }]
        : []
    }

    const rows = typedRows(values, field.key)

    if (field.required && rows.length === 0) {
      return [{ field: field.key, message: "Add at least one row." }]
    }

    return rows.flatMap(({ row, index }) =>
      field.columns
        .filter(
          ({ key, required, numbered }) =>
            required &&
            !numbered &&
            // It is Pending until the supervisor sets it, and stops nothing.
            key !== SIGN_OFF &&
            // The app knows the role of someone on the project.
            !(key === "role" && isUuid(textIn(row, "name"))) &&
            isEmpty(row[key])
        )
        .map(({ key }) => ({
          field: field.key,
          row: index,
          column: key,
          message:
            field.key === "attendance" && key === "attendance"
              ? "Say whether they came."
              : REQUIRED,
        }))
    )
  })
}

export const finalProblems = (
  form: MinutesForm,
  values: JsonObject
): FieldError[] => [
  ...missingAnswers(form, values),
  ...minutesProblems(form, values),
]
