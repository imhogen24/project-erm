import type { JsonObject } from "@imhogen/engine/db/schema"

import type { Meeting } from "@/db/schema"
import { tableOf } from "@/lib/gate"
import type { MinutesForm } from "@/lib/minutes/form"
import { textIn, typedRows } from "@/lib/minutes/rows"

// The tables every form has after its own part.
const itemTables = ["decisions", "parked", "tasks"]

// Whether draft minutes still hold only what the app put there when their meeting was
// confirmed or changed, so nothing anyone wrote is lost with them. `values` is what the
// form of the draft holds.
export function isUntouchedDraft({
  form: { definition, own },
  values,
  meeting,
  invited,
}: {
  form: Pick<MinutesForm, "definition" | "own">
  values: JsonObject
  meeting: Pick<
    Meeting,
    | "title"
    | "date"
    | "startsAt"
    | "endsAt"
    | "timeZone"
    | "facilitatorId"
    | "noteTakerId"
  >
  // The IDs of everyone invited.
  invited: readonly string[]
}): boolean {
  const isAsMade = (
    [
      ["title", meeting.title],
      ["date", meeting.date],
      ["start", meeting.startsAt],
      ["end", meeting.endsAt],
      ["zone", meeting.timeZone],
      ["facilitator", meeting.facilitatorId],
      ["noteTaker", meeting.noteTakerId],
      ["recordingLink", ""],
    ] as const
  ).every(([key, was]) => textIn(values, key) === (was ?? ""))

  const attendance = tableOf(values, "attendance")

  const isOnlyInvited =
    attendance.length === invited.length &&
    // A guest is held by a name, which is nobody's ID.
    invited.every((id) =>
      attendance.some((row) => textIn(row, "name") === id)
    ) &&
    attendance.every(
      (row) => textIn(row, "attendance") === "" && textIn(row, "notes") === ""
    )

  // Without the app's own count of the rows.
  const ownFields = definition.fields.filter(
    ({ key, hidden }) => own.includes(key) && !hidden
  )

  const isEmpty = ownFields.every(({ key, type }) =>
    type === "table"
      ? typedRows(values, key).length === 0
      : textIn(values, key).trim() === ""
  )

  return (
    isAsMade &&
    isOnlyInvited &&
    values.recordingAgreed !== true &&
    isEmpty &&
    itemTables.every((table) => typedRows(values, table).length === 0)
  )
}
