import { z } from "zod"

import type { JsonObject } from "../db/schema"
import { chartOf, type ChartDrawing } from "./chart"
import { rowNumber } from "./fixed-rows"
import { picksOf } from "./multi-pick"
import type { DiagramField, Field } from "../tools/define-tool"
import type { FormValues } from "./values"

// What a transformation diagram shows, such as P3a.1's: the process in the
// middle, the operands going in and coming out, each as "Operand · Type",
// and each operator group with its entries. A group with no entries still
// shows its heading.
export type TransformationDrawing = {
  kind: "transformation"
  process: string
  inputs: string[]
  outputs: string[]
  operators: { group: string; entries: string[] }[]
}

// One stage of an operations flow: its SID and name, its operators, and the
// SID of the stage it leads to, if any. A stage with no upstream starts the
// flow, and one with no downstream ends it.
export type FlowStage = {
  sid: string
  stage: string
  operators: string[]
  downstream: string | undefined
  starts: boolean
  ends: boolean
}

// What an operations flow shows, such as P3a.2's: one box per stage, in
// the table's order, each with an arrow to its downstream stage.
export type OperationsFlowDrawing = {
  kind: "operationsFlow"
  stages: FlowStage[]
}

// One drawing per diagram kind; a new kind adds its own.
export type Drawing =
  TransformationDrawing | OperationsFlowDrawing | ChartDrawing

// The keys of the fields a diagram is drawn from, so it is drawn again as they change,
// and whoever takes it as a figure uses them. For a chart of a list the app works out,
// they are the fields the list is worked out from.
export const fieldsDrawnFrom = (diagram: DiagramField): string[] => [
  ...Object.values(diagram.from).filter((key) => key !== undefined),
  ...(diagram.kind === "chart" ? (diagram.worksFrom ?? []) : []),
]

// Whether there is anything to show. A chart with no numbers is empty.
export const isEmptyDrawing = (drawing: Drawing): boolean =>
  drawing.kind === "chart" && drawing.points.length === 0

// A typed answer as trimmed text; anything else reads as empty.
const text = z
  .union([z.string(), z.number()])
  .transform((value) => String(value).trim())
  .catch("")

const rows = z.array(z.record(z.string(), z.json())).catch([])

type Row = z.output<typeof rows>[number]

// "Fresh Meat · M", or the operand alone when no type is picked. A row with
// no operand is left out.
function operandsOf(list: Row[]) {
  return list.flatMap((row) => {
    const operand = text.parse(row.operand)
    const type = text.parse(row.type)

    if (operand === "") {
      return []
    }

    return [type === "" ? operand : `${operand} · ${type}`]
  })
}

// What a stage's box says under its operators, on the tool page and in the
// PDF: where it starts or ends the flow, and the stage it leads to when that
// is not the box that follows it.
export function stageNotes(stage: FlowStage, next: FlowStage | undefined) {
  return [
    stage.starts ? "Start" : undefined,
    stage.downstream !== undefined && stage.downstream !== next?.sid
      ? `Then ${stage.downstream}`
      : undefined,
    stage.ends ? "End" : undefined,
  ].filter((note) => note !== undefined)
}

// The place (counted from 0) of the row a pick of another row names, such
// as "3" or "Task 3", or undefined for "-", "None", nothing, or a row that
// is not there.
function pickedRow(value: string, prefix: string, rowCount: number) {
  const place = Number(value.slice(prefix.length))

  return value.startsWith(prefix) &&
    /^[1-9]\d*$/.test(value.slice(prefix.length)) &&
    place <= rowCount
    ? place - 1
    : undefined
}

// The flow an operations flow diagram draws from its stages table.
function operationsFlowOf(
  fields: readonly Field[],
  stagesKey: string,
  values: Readonly<FormValues | JsonObject>
): OperationsFlowDrawing {
  const table = fields.find((field) => field.key === stagesKey)
  const columns = table?.type === "table" ? table.columns : []
  const numbered = columns.find((column) => column.numbered)

  const prefixOf = (key: string) => {
    const column = columns.find((each) => each.key === key)

    return column?.type === "select"
      ? (column.optionsFromRows?.prefix ?? "")
      : ""
  }

  const stageRows = rows.parse(values[stagesKey])

  // The number a stage shows. A flow's table always has a numbered column.
  const sidOf = (index: number) =>
    numbered ? (rowNumber(numbered, index, stageRows[index]) ?? "") : ""

  const link = (row: Row, key: string) =>
    pickedRow(text.parse(row[key]), prefixOf(key), stageRows.length)

  return {
    kind: "operationsFlow",
    stages: stageRows.map((row, index) => {
      const downstream = link(row, "downstream")

      return {
        sid: sidOf(index),
        stage: text.parse(row.stage),
        operators: picksOf(text.parse(row.operators)),
        downstream: downstream === undefined ? undefined : sidOf(downstream),
        starts: link(row, "upstream") === undefined,
        ends: downstream === undefined,
      }
    }),
  }
}

// The picture a diagram field draws from the record's `values`, as they are
// typed or as they were saved.
export function drawingOf(
  fields: readonly Field[],
  diagram: DiagramField,
  values: Readonly<FormValues | JsonObject>
): Drawing {
  if (diagram.kind === "operationsFlow") {
    return operationsFlowOf(fields, diagram.from.stages, values)
  }

  if (diagram.kind === "chart") {
    return chartOf(fields, diagram, values)
  }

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
