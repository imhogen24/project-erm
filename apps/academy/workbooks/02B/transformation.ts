import { defineTool } from "@imhogen/engine/tools/define-tool"

import { DESIGN_BRIEF, TRANSFORMATION } from "@/lib/tool-id"

import { lastNumber } from "../totals"
import {
  EITHER,
  LEAST,
  NO_STAGE,
  operandColumns,
  operands,
  operatorName,
  operatorPicks,
  operators,
} from "./fixed-rows"

const isEither = (key: string) => EITHER.some((each) => each === key)

// Another stage of the same table, by its ID, or "-" for none.
const stagePick = (key: string, label: string) => ({
  key,
  label,
  type: "select" as const,
  options: [NO_STAGE],
  optionsFromKeptRows: { describedBy: "name" },
  required: true,
})

// P3a: what goes in, what is done to it and what comes out, and who and what takes
// part. That a row needs the environment or the information system, and that one
// stage is the first and one the last, is in lib/concept-work.ts.
export const transformation = defineTool({
  id: TRANSFORMATION,
  name: "TrfP & Operators",
  workbook: "02B",
  tier: "both",
  fields: [
    {
      key: "primaryObjective",
      label: "Primary Objective",
      type: "longText",
      inherited: { tool: DESIGN_BRIEF, field: "primaryObjective" },
    },
    {
      key: "operands",
      label: "Transformation operands & operator mapping",
      type: "table",
      required: true,
      onlyFixedRows: true,
      fixedRows: operands.map((operand) => ({ operand })),
      columns: [
        { key: "operand", label: "Operand Type", type: "text" },
        ...operandColumns.map(({ key, label }) => ({
          key,
          label,
          type: "longText" as const,
          required: true,
        })),
        ...operators.map((operator) => ({
          key: operator.key,
          label: operatorName(operator),
          type: "text" as const,
          required: !isEither(operator.key),
        })),
      ],
    },
    {
      key: "stages",
      label: "Transformation process stages",
      type: "table",
      required: true,
      startsWithRow: LEAST.stages,
      leastRows: LEAST.stages,
      confirmRemove: true,
      columns: [
        {
          key: "id",
          label: "Stage ID",
          type: "text",
          numbered: { prefix: "SID-", digits: 2, keptIn: "lastStage" },
        },
        {
          key: "name",
          label: "Process Stage Name",
          type: "text",
          required: true,
        },
        stagePick("previous", "Prev SID"),
        stagePick("next", "Next SID"),
        { key: "operators", label: "Primary Operators", ...operatorPicks },
        {
          key: "activity",
          label: "Detailed Transformation Activity",
          type: "longText",
          required: true,
        },
        {
          key: "principle",
          label: "Physical Principle",
          type: "text",
          required: true,
        },
        {
          key: "outputState",
          label: "Stage Output State",
          type: "text",
          required: true,
        },
      ],
    },
    lastNumber("lastStage"),
    {
      key: "processDiagram",
      label: "Transformation process diagram",
      type: "drawing",
      required: true,
    },
  ],
})
