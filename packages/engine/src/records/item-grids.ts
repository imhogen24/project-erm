import type { Transaction } from "../db"
import type { JsonObject } from "../db/schema"
import {
  gridItemsIn,
  gridRowsIn,
  itemGridOf,
  itemGridProblems,
  itemGridsOf,
  itemGridToSave,
  withoutGone,
} from "../fields/item-grid"
import type { Field, ItemGridField } from "../tools/define-tool"
import { tools } from "../tools/registry"

import { pickedFrom } from "./project-reads"
import type { FieldError } from "./validate"

type Reader = Pick<Transaction, "select">

type ReadTool = (tool: string) => Promise<JsonObject>

// The grid with the items and the rows of the other tools it follows, as `read` gives
// their answers.
async function withSources(
  field: ItemGridField,
  read: ReadTool
): Promise<ItemGridField> {
  const { itemsFrom, rows } = field

  return {
    ...field,
    sources: {
      items: itemsFrom.tool
        ? gridItemsIn(field, await read(itemsFrom.tool))
        : [],
      rows:
        "from" in rows && rows.from.tool
          ? gridRowsIn(rows.from, await read(rows.from.tool))
          : [],
    },
  }
}

// The fields of a tool, each item grid with what it follows as `read` gives its
// answers, with no database.
export async function gridSourcesFrom(
  fields: readonly Field[],
  read: ReadTool
): Promise<Field[]> {
  const found: Field[] = []

  for (const field of fields) {
    found.push(
      field.type === "itemGrid" ? await withSources(field, read) : field
    )
  }

  return found
}

// The fields of a tool, each item grid with what it follows as a pick list reads it, or
// as `read` gives it, such as in an earlier version.
export async function withGridSources(
  database: Reader,
  projectId: string,
  fields: readonly Field[],
  read: ReadTool = (tool) => pickedFrom(database, projectId, tool)
): Promise<Field[]> {
  return gridSourcesFrom(fields, read)
}

const gridsOf = (toolId: string) =>
  itemGridsOf(tools.getTool(toolId)?.fields ?? [])

// What stops a submit in the grids of a record: an answer that is missing, and a pick
// that its row no longer offers.
export async function unmetItemGrids(
  database: Reader,
  record: { projectId: string; toolId: string; payload: JsonObject }
): Promise<FieldError[]> {
  const grids = await withGridSources(
    database,
    record.projectId,
    gridsOf(record.toolId)
  )

  return itemGridsOf(grids).flatMap((field) =>
    itemGridProblems(field, record.payload)
  )
}

// The values as a save keeps them: without the answers for an item or a row that
// another tool no longer has, or that was removed here. Nothing is dropped for a tool
// that has no answers at all.
export async function withoutGoneAnswers(
  database: Reader,
  projectId: string,
  toolId: string,
  values: JsonObject
): Promise<JsonObject> {
  const next = { ...values }

  for (const field of gridsOf(toolId)) {
    if (values[field.key] === undefined) {
      continue
    }

    const { itemsFrom, rows } = field
    const value = itemGridOf(values[field.key])

    const idsFrom = async (
      tool: string,
      ids: (payload: JsonObject) => { id: string }[]
    ) => {
      const payload = await pickedFrom(database, projectId, tool)

      return Object.keys(payload).length === 0
        ? undefined
        : ids(payload).map(({ id }) => id)
    }

    const known = withoutGone(value, {
      items: itemsFrom.tool
        ? await idsFrom(itemsFrom.tool, (payload) =>
            gridItemsIn(field, payload)
          )
        : undefined,
      rows:
        "from" in rows
          ? // Those of its own table went as the rows got their IDs (kept-ids.ts).
            rows.from.tool
            ? await idsFrom(rows.from.tool, (payload) =>
                gridRowsIn(rows.from, payload)
              )
            : undefined
          : "added" in rows
            ? value.rows
            : undefined,
    })

    const kept = itemGridToSave(field, known)

    if (kept) {
      next[field.key] = kept
    } else {
      delete next[field.key]
    }
  }

  return next
}
