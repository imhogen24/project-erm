import { z } from "zod"

import type { JsonValue } from "@/db/schema"
import { drawingValue, type DrawingValue } from "@/lib/drawing-value"
import { letterOf } from "@/lib/list-cell"

// A concept-synthesis grid (P4.2a / P4.2b): rows are fixed (kept from a
// source) and concepts are user-added columns A, B, C... Each cell holds a
// pick (one option from that row's morphological-matrix options) and a
// drawing canvas that starts as a copy of the picked option's picture.

export type CopiedPicture = { pick: string; scene: string; image: string }

export type ConceptGridCell = {
  pick?: string
  picture?: DrawingValue
  // The source picture this cell's picture was copied from, so we know
  // whether the user has edited it (ids differ) before replacing on pick
  // change.
  copiedFrom?: CopiedPicture
}

export type ConceptGridRow = { name: string }

export type ConceptGridValue = {
  rows: ConceptGridRow[]
  concepts: { cells: ConceptGridCell[] }[]
  remarks?: string[]
}

const copiedFrom = z
  .object({
    pick: z.string(),
    scene: z.string(),
    image: z.string(),
  })
  .optional()
  .catch(undefined)

const cell = z
  .object({
    pick: z.string().optional().catch(undefined),
    picture: drawingValue.optional().catch(undefined),
    copiedFrom,
  })
  .catch({})

export const conceptGridValue = z
  .object({
    rows: z
      .array(z.object({ name: z.string().catch("") }).catch({ name: "" }))
      .catch([]),
    concepts: z
      .array(z.object({ cells: z.array(cell).catch([]) }).catch({ cells: [] }))
      .catch([]),
    remarks: z.array(z.string().catch("")).catch([]),
  })
  .catch({ rows: [], concepts: [], remarks: [] })

export function conceptGridOf(
  value: ConceptGridValue | JsonValue | undefined
): ConceptGridValue {
  return conceptGridValue.parse(value)
}

export function conceptLabel(index: number): string {
  return letterOf(index)
}

export function conceptNameAt(name: string, index: number): string {
  return `${capitalised(name)} ${conceptLabel(index)}`
}

export function emptyConcept(rowCount: number) {
  return { cells: Array.from({ length: rowCount }, () => ({})) }
}

// One option a pick can hold, resolved per row from the source matrix.
export type MatrixOption = {
  id: string // "2B Slice Thickness B"
  name: string
  picture?: DrawingValue
}

export type ConceptGridOption = {
  id: string
  name: string
  picture?: DrawingValue
}

export type ConceptGridRowOptions = {
  sourceRecordId: string | null
  rows: ConceptGridOption[][]
}

export function matrixOptionId(
  rowIndex: number,
  optionIndex: number,
  name: string
): string {
  const base = `${rowIndex + 1}${letterOf(optionIndex)}`
  const trimmed = name.trim()

  return trimmed === "" ? base : `${base} ${trimmed}`
}

// Whether the current picture is still the untouched copy of its source.
export function isUneditedCopy(cell: ConceptGridCell): boolean {
  const { picture, copiedFrom } = cell

  if (!picture || !copiedFrom) {
    return false
  }

  return (
    picture.scene === copiedFrom.scene && picture.image === copiedFrom.image
  )
}

function capitalised(text: string) {
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}`
}
