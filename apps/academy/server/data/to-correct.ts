import type { JsonObject } from "@imhogen/engine/db/schema"
import { gridSourcesOf } from "@imhogen/engine/fields/item-grid"
import {
  inOneLine,
  rowNamesOf,
  wordsOfErrors,
} from "@imhogen/engine/records/error-words"
import {
  validateAgainst,
  type FieldError,
} from "@imhogen/engine/records/validate"
import type { ToolDefinition } from "@imhogen/engine/tools/define-tool"
import { z } from "zod"

import type { ToCorrect } from "@/lib/import-data"

// The mistakes of a data file in words. A file of 1 MB may have tens of thousands, so the
// rows of a field are read and named once, not once for each.

export type Mistakes = {
  tool: ToolDefinition
  // The answers with the IDs the file has.
  named: JsonObject
  errors: readonly FieldError[]
}

// The cells of a grid that are wrong. The check names only the grid, so each cell is
// checked alone.
function wrongGridCells(
  tool: ToolDefinition,
  named: JsonObject,
  key: string
): ToCorrect[] {
  const field = tool.fields.find((each) => each.key === key)
  const cells = z.record(z.string(), z.record(z.string(), z.json()))

  const value = z
    .object({
      own: cells.catch({}).default({}),
      cells: z.record(z.string(), cells).catch({}).default({}),
    })
    .safeParse(named[key]).data

  if (field?.type !== "itemGrid" || !value) {
    return []
  }

  const alone = { ...tool, fields: [field] }
  const { rows } = gridSourcesOf(field, named)
  const names = rowNamesOf(field, rows)
  const nameById = new Map(rows.map(({ id }, index) => [id, names[index]]))
  const nameOf = (id: string) => nameById.get(id) ?? id

  const problemsOf = (answer: string, grid: JsonObject): ToCorrect[] => {
    const checked = validateAgainst(
      alone,
      { [key]: grid },
      { forSubmit: false }
    )

    return checked.ok
      ? []
      : checked.errors.map(({ message }) => ({ answer, problem: message }))
  }

  return [
    ...Object.entries(value.own).flatMap(([row, held]) =>
      Object.entries(held).flatMap(([cell, answer]) => {
        const label = [...field.before, ...field.after].find(
          (column) => column.key === cell
        )?.label

        return problemsOf(inOneLine(field.label, nameOf(row), label ?? cell), {
          own: { [row]: { [cell]: answer } },
        })
      })
    ),
    ...Object.entries(value.cells).flatMap(([item, held]) =>
      Object.entries(held).flatMap(([row, answers]) =>
        Object.entries(answers).flatMap(([cell, answer]) => {
          const label = field.cells.find((each) => each.key === cell)?.label

          return problemsOf(
            inOneLine(field.label, nameOf(row), `${item} ${label ?? cell}`),
            { cells: { [item]: { [row]: { [cell]: answer } } } }
          )
        })
      )
    ),
  ]
}

export function toCorrectIn({ tool, named, errors }: Mistakes): ToCorrect[] {
  const words = wordsOfErrors(tool.fields, named, errors)
  // A grid has an error for each wrong cell. The first of them names every one.
  const grids = new Map<string, ToCorrect[]>()

  const mistakes = errors.flatMap((error, index): ToCorrect[] => {
    const itself = { answer: words[index]!, problem: error.message }

    if (error.row !== undefined) {
      return [itself]
    }

    const known = grids.get(error.field)
    const cells = known ?? wrongGridCells(tool, named, error.field)

    grids.set(error.field, cells)

    if (cells.length === 0) {
      return [itself]
    }

    return known ? [] : cells
  })

  return [
    ...new Map(
      mistakes.map((each) => [`${each.answer}\n${each.problem}`, each])
    ).values(),
  ]
}
