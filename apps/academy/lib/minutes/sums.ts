import type { JsonObject } from "@imhogen/engine/db/schema"
import { z } from "zod"

import type { Agenda, MinutesForm } from "./form"
import { typedRows } from "./rows"

// What the app works out of a set of minutes, on the page as it is typed and on the
// server. It informs and stops nothing. Rows nobody typed in do not count.

const QUORUM = 0.5

export type Sums = Pick<MinutesForm, "code" | "agenda">

const wholeMinutes = z.number().int().min(1).optional().catch(undefined)

// The minutes of a row of the agenda. Undefined while there are none that count.
export const minutesIn = (cell: JsonObject[string] | undefined) =>
  wholeMinutes.parse(cell)

export const agendaMinutes = (agenda: Agenda, values: JsonObject): number =>
  typedRows(values, agenda.table).reduce(
    (total, { row }) => total + (minutesIn(row[agenda.minutes]) ?? 0),
    0
  )

// Half is a quorum, but a kick-off needs everyone.
export function attendanceSums(values: JsonObject, needsEveryone = false) {
  const rows = typedRows(values, "attendance")

  const present = rows.filter(({ row }) => row.attendance === "Present").length
  const rate = rows.length === 0 ? 0 : present / rows.length

  const whole = rate === 1 ? "Everyone present" : "Check absences"
  const half = rate >= QUORUM ? "Quorum met" : "Low attendance"

  return {
    present: `${present} of ${rows.length} present`,
    presentRate: `${(rate * 100).toFixed(1)}%`,
    quorum: needsEveryone ? whole : half,
  }
}

// The tasks that are not resolved.
export const openTasks = (values: JsonObject) =>
  typedRows(values, "tasks").filter(({ row }) => row.status !== "Resolved")

export function taskSums(values: JsonObject) {
  const all = typedRows(values, "tasks").length
  const open = openTasks(values)
  const high = open.filter(({ row }) => row.priority === "High").length

  return {
    resolved: `${all - open.length} of ${all} resolved`,
    openHigh: `${high} open high`,
    closing: high === 0 ? "Ready to close" : "Open high-priority tasks",
  }
}
