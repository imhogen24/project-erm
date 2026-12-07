import { z } from "zod"

import type { JsonObject } from "@/db/schema"
import type { DiagramField, Field, FormValues } from "@/lib/tool-definition"

// What a transformation diagram shows, such as CATK2.1's: the process in the
// middle, the operands going in and coming out, each as "Operand (Type)",
// and each operator group with its entries. A group with no entries still
// shows its heading.
export type TransformationDrawing = {
  kind: "transformation"
  process: string
  inputs: string[]
  outputs: string[]
  operators: { group: string; entries: string[] }[]
}

// One drawing per diagram kind; a new kind adds its own.
export type Drawing = TransformationDrawing

// A typed answer as trimmed text; anything else reads as empty.
const text = z
  .union([z.string(), z.number()])
  .transform((value) => String(value).trim())
  .catch("")

const rows = z.array(z.record(z.string(), z.json())).catch([])

type Row = z.output<typeof rows>[number]

// "Fresh Meat (M)", or the operand alone when no type is picked. A row with
// no operand is left out.
function operandsOf(list: Row[]) {
  return list.flatMap((row) => {
    const operand = text.parse(row.operand)
    const type = text.parse(row.type)

    if (operand === "") {
      return []
    }

    return [type === "" ? operand : `${operand} (${type})`]
  })
}

// The picture a diagram field draws from the record's `values`, as they are
// typed or as they were saved.
export function drawingOf(
  fields: readonly Field[],
  diagram: DiagramField,
  values: Readonly<FormValues | JsonObject>
): Drawing {
  const { from } = diagram
  const operators = fields.find((field) => field.key === from.operators)
  const groups = operators?.type === "table" ? operators.columns : []
  const operatorRows = rows.parse(values[from.operators])

  return {
    kind: "transformation",
    process: text.parse(values[from.process]),
    inputs: operandsOf(rows.parse(values[from.inputs])),
    outputs: operandsOf(rows.parse(values[from.outputs])),
    operators: groups.map((column) => ({
      group: column.label,
      entries: operatorRows
        .map((row) => text.parse(row[column.key]))
        .filter((entry) => entry !== ""),
    })),
  }
}
