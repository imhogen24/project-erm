import type { ConceptGridValue } from "./concept-grid"
import type { DrawingValue } from "./drawing-value"
import type { ListItem } from "./list-cell"
import type { ItemGridValue } from "./item-grid"
import type { ScoreGridValue } from "./score-grid"

// The values a record's fields hold, as a form and a screen read them.

// Written by the approval step, never in the form.
export type Signature = { signedBy: string; signedAt: string }

// Each checklist item, answered yes or no.
export type ChecklistValue = Record<string, boolean>

// A list cell holds its items (fields/list-cell.ts), and a drawing cell its
// two files.
export type CellValue =
  | string
  | number
  | boolean
  | null
  | ChecklistValue
  | Signature
  | ListItem[]
  | DrawingValue

export type TableRow = Record<string, CellValue>

// A drawing field holds its two files (fields/drawing-value.ts).
export type FieldValue =
  CellValue | TableRow[] | ConceptGridValue | ScoreGridValue | ItemGridValue

export type FormValues = Record<string, FieldValue>
