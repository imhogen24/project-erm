import { z } from "zod"

import type { JsonObject, JsonValue } from "../db/schema"
import { drawingOf, fieldsDrawnFrom, isEmptyDrawing } from "../fields/diagrams"
import { drawingOfValue } from "../fields/drawing-value"
import {
  isGridWorkedOut,
  isGridWritten,
  itemGridOf,
  workedKeyOf,
} from "../fields/item-grid"
import type { Field, TableField, ToolDefinition } from "../tools/define-tool"

import { drawnGroupsOf, type Section } from "./record-document"

// One thing the PDF of a screen draws that somebody filled in, or that the app worked
// out whole: a table or a grid, a
// drawing or a diagram, or the plain fields that share one box.
export type DrawnPart = {
  // The key of its first field, which stays as long as the screen has it.
  key: string
  title: string
  // The keys of the fields it shows, and of those a diagram in it is drawn from.
  fields: string[]
  sections: Section[]
}

const jsonList = z.array(z.json())

const jsonObject = z.record(z.string(), z.json())

const rowsOf = z.array(jsonObject.catch({})).catch([])

// Whether a saved answer says something. An unticked box alone does not.
function saysSomething(value: JsonValue | undefined): boolean {
  if (value === undefined || value === null || value === false) {
    return false
  }

  const list = jsonList.safeParse(value)

  if (list.success) {
    return list.data.some(saysSomething)
  }

  const object = jsonObject.safeParse(value)

  return object.success
    ? Object.values(object.data).some(saysSomething)
    : String(value).trim() !== ""
}

// Whether any row holds more than what the definition puts there. In a table the app
// fills in whole, its own cells count.
function isTableFilled(
  { columns, fixedRows, readOnly }: TableField,
  value: JsonValue | undefined
): boolean {
  const typed = columns.filter(
    (column) => !column.systemFilled && !column.numbered
  )

  const counted =
    readOnly || typed.length === 0
      ? columns.filter((column) => !column.numbered)
      : typed

  return rowsOf
    .parse(value)
    .some((row, index) =>
      counted.some(
        ({ key, startsAs }) =>
          fixedRows?.[index]?.[key] === undefined &&
          String(row[key]) !== startsAs &&
          saysSomething(row[key])
      )
    )
}

function isFilled(
  fields: readonly Field[],
  field: Field,
  values: JsonObject
): boolean {
  const value = values[field.key]

  switch (field.type) {
    // A signature says who signed and a fixed text is the sheet's own: no answers.
    case "signature":
    case "instruction":
    case "staticList":
    case "pdfPreview":
      return false
    case "table":
      return isTableFilled(field, value)
    case "itemGrid":
      return (
        isGridWritten(itemGridOf(value)) ||
        isGridWorkedOut(field, values[workedKeyOf(field)])
      )
    case "drawing":
      return drawingOfValue(value)?.image !== undefined

    case "diagram": {
      if (field.kind === "chart") {
        return !isEmptyDrawing(drawingOf(fields, field, values))
      }

      return fields.some(
        (each) =>
          fieldsDrawnFrom(field).includes(each.key) &&
          isFilled(fields, each, values)
      )
    }

    default:
      return saysSomething(value)
  }
}

// The parts of a screen, in its order. `tool` and `values` are as the page shows them,
// without hidden fields and with what the app works out. What nobody filled in is left
// out, and fields that go on in the box of earlier ones belong to that part.
export function drawnPartsOf(
  tool: ToolDefinition,
  values: JsonObject,
  names?: ReadonlyMap<string, string>
): DrawnPart[] {
  const boxes: ReturnType<typeof drawnGroupsOf> = []

  for (const group of drawnGroupsOf(tool, values, { names })) {
    const box = group.continues
      ? boxes.find(
          ({ title, fields }) =>
            title === group.title && fields[0]!.section === group.title
        )
      : undefined

    // Only another run of plain fields, never a table that has the section's title.
    if (box?.sections[0]?.kind === "rows") {
      box.fields.push(...group.fields)
      box.sections.push(...group.sections)
    } else {
      boxes.push({ ...group, fields: [...group.fields] })
    }
  }

  return boxes.flatMap(({ title, fields, sections }) =>
    fields.some((field) => isFilled(tool.fields, field, values))
      ? [
          {
            key: fields[0]!.key,
            title,
            fields: [
              ...new Set(
                fields.flatMap((field) => [
                  field.key,
                  ...(field.type === "diagram" ? fieldsDrawnFrom(field) : []),
                ])
              ),
            ],
            sections,
          },
        ]
      : []
  )
}
