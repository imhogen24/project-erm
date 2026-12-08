import type { DrawingValue } from "@/lib/drawing-value"

// What a component may know about a tool definition and a server check.
export type {
  Column,
  DiagramField,
  DrawingField,
  Field,
  FieldType,
  TableField,
  Tier,
  ToolDefinition,
} from "@/server/tools/define-tool"

export type { FieldError } from "@/server/records/validate"

// Written by the approval step, never in the form.
export type Signature = { signedBy: string; signedAt: string }

// Each checklist item, answered yes or no.
export type ChecklistValue = Record<string, boolean>

export type CellValue =
  string | number | boolean | null | ChecklistValue | Signature

export type TableRow = Record<string, CellValue>

// A drawing field holds its two files (lib/drawing-value.ts).
export type FieldValue = CellValue | TableRow[] | DrawingValue

export type FormValues = Record<string, FieldValue>
