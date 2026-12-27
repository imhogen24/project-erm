import type { JsonObject } from "@imhogen/engine/db/schema"

import type { MinutesFormCode } from "@/db/minutes-lists"

import type { Agenda } from "./form"
import { textIn, typedRows } from "./rows"
import { SIGN_OFF, SIGNED_TABLE } from "./sign-off"
import { agendaMinutes, attendanceSums, taskSums, type Sums } from "./sums"

// What each form's own table adds up to. Like every sum of the minutes it informs and
// stops nothing, and rows nobody typed in do not count. A form that says nothing of an
// empty table has no word for it.

const TOPICS_NEEDED = 2

const counted = (count: number, one: string, many = `${one}s`) =>
  `${count} ${count === 1 ? one : many}`

// How many of a table's typed rows there are, and how many hold an answer in a column.
function rowsOf(values: JsonObject, table: string) {
  const rows = typedRows(values, table).map(({ row }) => row)

  return {
    all: rows.length,
    holding: (column: string, answer: string) =>
      rows.filter((row) => textIn(row, column) === answer).length,
  }
}

function agendaTime(agenda: Agenda, values: JsonObject) {
  const { table, one, many } = agenda

  return {
    topics: counted(typedRows(values, table).length, one, many),
    agendaTime: `${agendaMinutes(agenda, values)} min`,
  }
}

export const agendaSums = (agenda: Agenda, values: JsonObject) => ({
  ...agendaTime(agenda, values),
  agendaState:
    typedRows(values, agenda.table).length >= TOPICS_NEEDED
      ? "Complete"
      : "Add items",
})

function kickoffSums(values: JsonObject) {
  const { all, holding } = rowsOf(values, "goals")
  const clear = holding("clear", "Yes")

  const isEveryoneThere =
    attendanceSums(values, true).quorum === "Everyone present"

  return {
    goalsClear: `${clear} of ${all} clear`,
    sprintState:
      all > 0 && clear === all && isEveryoneThere
        ? "Ready to start"
        : "Unblock first",
  }
}

function syncSums(values: JsonObject) {
  const { all, holding } = rowsOf(values, "workstreams")
  const blocked = holding("syncStatus", "Blocked")
  const word = blocked === 0 ? "No blockers" : "Escalate blockers"

  return {
    workstreamCount: counted(all, "workstream"),
    blocked: `${blocked} blocked`,
    syncState: all === 0 ? "" : word,
  }
}

function reviewSums(agenda: Agenda, values: JsonObject) {
  const { all, holding } = rowsOf(values, agenda.table)

  const word =
    holding("gateStatus", "Blocked") === 0 ? "Review clear" : "Gate blocked"

  return {
    ...agendaTime(agenda, values),
    passes: `${holding("gateStatus", "Pass")} of ${all} passed`,
    reviewState: all === 0 ? "" : word,
  }
}

function defenseSums(values: JsonObject) {
  const { all, holding } = rowsOf(values, SIGNED_TABLE)
  const revisions = holding("revision", "Yes")

  const word =
    revisions === 0 && holding(SIGN_OFF, "Approved") === all
      ? "Approved"
      : "Revision or pending"

  return {
    questionCount: counted(all, "question"),
    revisions: counted(revisions, "revision"),
    defenseState: all === 0 ? "" : word,
  }
}

// The sums of the forms whose rows take no time. A new form needs its own here, or an
// agenda.
const ownSums: Partial<
  Record<MinutesFormCode, (values: JsonObject) => JsonObject>
> = {
  MIN_KICKOFF: kickoffSums,
  MIN_TEAM_SYNC: syncSums,
  MIN_SUPERVISOR_DEFENSE: defenseSums,
}

export function formSums({ code, agenda }: Sums, values: JsonObject) {
  if (!agenda) {
    return ownSums[code]?.(values) ?? {}
  }

  return code === "MIN_TECH_REVIEW"
    ? reviewSums(agenda, values)
    : agendaSums(agenda, values)
}

export const minutesSums = (form: Sums, values: JsonObject): JsonObject => ({
  ...attendanceSums(values, form.code === "MIN_KICKOFF"),
  ...formSums(form, values),
  ...taskSums(values),
})
