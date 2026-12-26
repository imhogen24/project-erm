import { defineTool } from "@imhogen/engine/tools/define-tool"

import {
  boundaryRows,
  briefTexts,
  LOCKED,
  stakeholderClasses,
  statusKeyOf,
  VERIFIED,
} from "./fixed-rows"
import { DESIGN_BRIEF } from "@/lib/tool-id"

// P1.1: the problem, the goals, the people involved and the limits of the
// system. A new one starts with the project form's problem statement
// (server/phases/starting-values.ts).
export const designBrief = defineTool({
  id: DESIGN_BRIEF,
  name: "Design Brief",
  workbook: "02A",
  tier: "both",
  fields: [
    ...briefTexts.flatMap(({ key, label }) => [
      {
        key,
        label,
        type: "longText" as const,
        required: true,
        section: "Problem definition & design objectives",
      },
      {
        key: statusKeyOf(key),
        label: `${label}: Verification Status`,
        type: "select" as const,
        options: ["Draft", "Needs Clarification", VERIFIED],
        required: true,
        section: "Problem definition & design objectives",
      },
    ]),
    {
      key: "stakeholders",
      label: "Stakeholder analysis",
      type: "table",
      required: true,
      onlyFixedRows: true,
      fixedRows: stakeholderClasses.map((stakeholder) => ({ stakeholder })),
      columns: [
        { key: "stakeholder", label: "Stakeholder Class", type: "text" },
        {
          key: "persona",
          label: "Specific Role / Persona",
          type: "text",
          required: true,
        },
        {
          key: "needs",
          label: "Key Needs & Expectations",
          type: "longText",
          required: true,
        },
        {
          key: "priority",
          label: "Priority",
          type: "select",
          options: ["High", "Medium", "Low"],
          required: true,
        },
        {
          key: "verified",
          label: "Verified?",
          type: "select",
          options: ["Yes", "No"],
          required: true,
        },
      ],
    },
    {
      key: "boundary",
      label: "System boundary, I/O operands & constraints",
      type: "table",
      required: true,
      onlyFixedRows: true,
      fixedRows: boundaryRows.map((row) => ({ ...row })),
      columns: [
        { key: "dimension", label: "Boundary Dimension", type: "text" },
        {
          key: "inScope",
          label: "In-Scope (Technical System TS)",
          type: "longText",
          required: true,
        },
        {
          key: "outOfScope",
          label: "Excluded / Out-of-Scope",
          type: "longText",
          required: true,
        },
        { key: "operandType", label: "Operand Type", type: "text" },
        {
          key: "constraint",
          label: "Constraint",
          type: "text",
          required: true,
        },
        {
          key: "status",
          label: "Status",
          type: "select",
          options: ["Open", LOCKED],
          startsAs: "Open",
          required: true,
        },
      ],
    },
    {
      key: "contextDiagram",
      label: "System boundary & context diagram",
      type: "drawing",
    },
  ],
})
