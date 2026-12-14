import type { DrawingValue } from "@/lib/drawing-value"
import type { ListItem } from "@/lib/list-cell"
import type { ConceptGridValue } from "@/lib/concept-grid"
import type { ScoreGridValue } from "@/lib/score-grid"

// What a component may know about a tool definition and a server check.
export type {
  Column,
  ConceptGridField,
  DiagramField,
  DrawingField,
  Field,
  FieldType,
  ScoreGridField,
  TableField,
  Tier,
  ToolDefinition,
} from "@/server/tools/define-tool"

export type { ConceptGridValue } from "@/lib/concept-grid"

export type { ScoreGridValue } from "@/lib/score-grid"

export type { FieldError } from "@/server/records/validate"

// Written by the approval step, never in the form.
export type Signature = { signedBy: string; signedAt: string }

// Each checklist item, answered yes or no.
export type ChecklistValue = Record<string, boolean>

// A list cell, such as P4.1a's options, holds its items (lib/list-cell.ts),
// and a drawing cell, such as P4.5b's organ structure, its two files.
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

// A drawing field holds its two files (lib/drawing-value.ts).
export type FieldValue =
  CellValue | TableRow[] | ConceptGridValue | ScoreGridValue

export type FormValues = Record<string, FieldValue>
