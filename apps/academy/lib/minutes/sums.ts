import type { JsonObject } from "@imhogen/engine/db/schema"
import { z } from "zod"

import type { MinutesForm } from "./form"
import { typedRows } from "./rows"

// What the app works out of a set of minutes, on the page as it is typed and on the
// server. It informs and stops nothing. Rows nobody typed in do not count.

const QUORUM = 0.5

const TOPICS_NEEDED = 2

export type Sums = Pick<MinutesForm, "agenda">

const wholeMinutes = z.number().int().min(1).optional().catch(undefined)

// The minutes of a row of the agenda. Undefined while there are none that count.
export const minutesIn = (cell: JsonObject[string] | undefined) =>
  wholeMinutes.parse(cell)

export const agendaMinutes = ({ agenda }: Sums, values: JsonObject): number =>
  typedRows(values, agenda.table).reduce(
    (total, { row }) => total + (minutesIn(row[agenda.minutes]) ?? 0),
    0
  )

export function attendanceSums(values: JsonObject) {
  const rows = typedRows(values, "attendance")

  const present = rows.filter(({ row }) => row.attendance === "Present").length
  const rate = rows.length === 0 ? 0 : present / rows.length

  return {
    present: `${present} of ${rows.length} present`,
    presentRate: `${(rate * 100).toFixed(1)}%`,
    quorum: rate >= QUORUM ? "Quorum met" : "Low attendance",
  }
}

export function agendaSums(form: Sums, values: JsonObject) {
  const { table, one, many } = form.agenda
  const count = typedRows(values, table).length

  return {
    topics: `${count} ${count === 1 ? one : many}`,
    agendaTime: `${agendaMinutes(form, values)} min`,
    agendaState: count >= TOPICS_NEEDED ? "Complete" : "Add items",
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

export const minutesSums = (form: Sums, values: JsonObject): JsonObject => ({
  ...attendanceSums(values),
  ...agendaSums(form, values),
  ...taskSums(values),
})
