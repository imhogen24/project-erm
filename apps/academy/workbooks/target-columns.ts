import type { Column } from "@imhogen/engine/tools/define-tool"

import {
  AT_LEAST,
  AT_MOST,
  BETWEEN,
  comparisons,
  ederProperties,
  EXACTLY,
  IS,
  PRIORITIES,
} from "@/lib/spec-lists"

// The cells of a specification, for every screen that writes one: 02A-P1.6, and the
// targets 04H-P8.3 hands on to a product design. Pure data. What a target says is in
// lib/spec-targets.ts.

// The cells a target is stored in, each used only by some comparisons.
export const targetCells: Record<
  "target" | "upTo" | "targetText",
  { column: string; is: string[] }
> = {
  target: {
    column: "comparison",
    is: [AT_LEAST, AT_MOST, EXACTLY, BETWEEN],
  },
  upTo: { column: "comparison", is: [BETWEEN] },
  targetText: { column: "comparison", is: [IS] },
}

export const targetColumns: Column[] = [
  {
    key: "property",
    label: "Eder Property (Pr1–Pr9)",
    type: "select",
    options: [...ederProperties],
    required: true,
  },
  {
    key: "parameter",
    label: "Specification Parameter",
    type: "text",
    required: true,
  },
  {
    key: "priority",
    label: "F/S/W",
    type: "select",
    options: Object.keys(PRIORITIES),
    optionNames: PRIORITIES,
    required: true,
  },
  {
    key: "comparison",
    label: "Comparison",
    type: "select",
    options: [...comparisons],
    required: true,
  },
  {
    key: "target",
    label: "Target Value",
    type: "number",
    usedWhen: targetCells.target,
  },
  {
    key: "upTo",
    label: "Up to",
    type: "number",
    usedWhen: targetCells.upTo,
  },
  {
    key: "targetText",
    label: "Target in words",
    type: "text",
    usedWhen: targetCells.targetText,
  },
  { key: "unit", label: "Unit", type: "text", required: true },
]
