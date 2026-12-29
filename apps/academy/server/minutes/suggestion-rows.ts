import type { JsonObject } from "@imhogen/engine/db/schema"
import { shownDay } from "@imhogen/engine/fields/shown-day"
import { waitingId } from "@imhogen/engine/fields/kept-ids"

import type { SuggestedCells } from "@/db/ai-lists"
import type { AiSuggestion } from "@/db/schema"
import { tableOf } from "@/lib/gate"
import type { MinutesForm } from "@/lib/minutes/form"
import type { LinkTarget } from "@/lib/minutes/record-link"
import { textIn } from "@/lib/minutes/rows"
import type { ShownSuggestion } from "@/lib/minutes/suggestions"

import type { MinutesPeople } from "./minutes-people"
import { itemTables } from "./minutes-values"

// Between a stored suggestion and the rows of the form.

type Suggested = Pick<AiSuggestion, "tableKey" | "rowId" | "cells" | "held">

const tableFor = ({ tableKey }: Pick<Suggested, "tableKey">) =>
  itemTables.find(({ table }) => table === tableKey)!

// The cells that can still be given: a person who left the project, or a record that is
// gone, leaves the cell empty, or as it is.
export function givenCells(
  suggestion: Suggested,
  {
    members,
    targets,
  }: {
    members: MinutesPeople["members"]
    targets: readonly LinkTarget[]
  }
): SuggestedCells {
  const { cells } = tableFor(suggestion)

  return Object.fromEntries(
    Object.entries(suggestion.cells).filter(([key, value]) => {
      if ("personId" in cells && key === cells.personId) {
        return members.some(({ id }) => id === value)
      }

      if ("link" in cells && key === cells.link) {
        return targets.some(({ link }) => link === value)
      }

      return true
    })
  )
}

// The values of the form with the suggestion in them, as if a student had typed it.
export function withSuggestion(
  values: JsonObject,
  suggestion: Suggested,
  given: SuggestedCells
): JsonObject {
  const { table, hasStatus } = tableFor(suggestion)
  const rows = tableOf(values, table)

  return {
    ...values,
    [table]:
      suggestion.rowId === null
        ? [
            ...rows,
            {
              // The save gives it the next ID of the table.
              id: waitingId(),
              ...given,
              ...(hasStatus && { status: "Open" }),
            },
          ]
        : rows.map((row) =>
            textIn(row, "id") === suggestion.rowId ? { ...row, ...given } : row
          ),
  }
}

const newTitles = {
  decision: "New decision",
  parked: "New open point",
  task: "New task",
}

// A suggestion as the panel shows it, with the labels of the form's own table.
export function shownSuggestion(
  form: Pick<MinutesForm, "definition">,
  suggestion: AiSuggestion,
  {
    names,
    linkNames,
    ...now
  }: Parameters<typeof givenCells>[1] & {
    // Everyone a cell may name, also somebody who left.
    names: ReadonlyMap<string, string>
    linkNames: Readonly<Record<string, string>>
  }
): ShownSuggestion {
  const { id, rowId, held, quote } = suggestion
  const { table, kind, cells } = tableFor(suggestion)
  const given = givenCells(suggestion, now)
  const field = form.definition.fields.find(({ key }) => key === table)

  const words = (key: string, value: string) => {
    if ("personId" in cells && key === cells.personId) {
      return names.get(value) ?? value
    }

    if ("link" in cells && key === cells.link) {
      return (
        now.targets.find(({ link }) => link === value)?.name ??
        linkNames[value] ??
        ""
      )
    }

    return shownDay(value)
  }

  const columns =
    field?.type === "table"
      ? field.columns.filter(
          ({ key, required }) =>
            given[key] !== undefined ||
            // What Finalize will ask for reads "Not given".
            (rowId === null && required && key !== "status")
        )
      : []

  return {
    id,
    title: rowId === null ? newTitles[kind] : `Change to ${rowId}`,
    ...(rowId === null && { about: given[cells.statement] }),
    cells: columns.map(({ key, label }) => ({
      label,
      now: words(key, given[key] ?? ""),
      ...(rowId !== null && { was: words(key, held[key] ?? "") }),
    })),
    quote,
    table,
    rowId,
    held,
    namesGone: rowId !== null && Object.keys(given).length === 0,
  }
}
