import { defineTool } from "@imhogen/engine/tools/define-tool"

import { CONCEPT_SYNTHESIS, MASTER_SPEC, MORPH_MATRIX } from "@/lib/tool-id"

import { lastNumber } from "../totals"
import { LEAST_CONCEPTS, MEETS } from "./concept-lists"

// P4.2: the concepts, each made of one solution for every row of the Morph Matrix, and
// whether each meets the Fixed specifications and the budget. The path and the verdict
// are worked out in lib/concept-choice.ts.
export const conceptSynthesis = defineTool({
  id: CONCEPT_SYNTHESIS,
  name: "Concept Synthesis",
  workbook: "02B",
  tier: "both",
  fields: [
    {
      key: "concepts",
      label: "Concepts",
      type: "table",
      required: true,
      startsWithRow: LEAST_CONCEPTS,
      leastRows: LEAST_CONCEPTS,
      confirmRemove: true,
      columns: [
        {
          key: "id",
          label: "Concept ID",
          type: "text",
          numbered: { prefix: "C", digits: 1, keptIn: "lastConcept" },
        },
        {
          key: "name",
          label: "Concept Name & Architecture",
          type: "text",
          required: true,
        },
        {
          key: "meetsFixed",
          label: "Meets Fixed (F) Specs?",
          type: "select",
          options: [MEETS.yes, MEETS.partial, MEETS.no],
          required: true,
        },
        {
          key: "notMet",
          label: "Fixed Specs Not Met",
          type: "select",
          multiple: true,
          options: [],
          optionsFrom: [
            {
              tool: MASTER_SPEC,
              field: "specifications",
              column: "id",
              describedBy: "parameter",
              onlyWhere: { column: "priority", is: "F" },
            },
          ],
          usedWhen: { column: "meetsFixed", is: [MEETS.partial, MEETS.no] },
        },
        {
          key: "cost",
          label: "Est. Unit Cost (GHS)",
          type: "currency",
          required: true,
        },
        {
          key: "strength",
          label: "Key Strength",
          type: "longText",
          required: true,
        },
        {
          key: "risk",
          label: "Key Risk / Limitation",
          type: "longText",
          required: true,
        },
        {
          key: "optionPath",
          label: "Morph Option Path",
          type: "text",
          systemFilled: true,
          wraps: true,
        },
        {
          key: "verdict",
          label: "Screening Verdict",
          type: "text",
          systemFilled: true,
          wraps: true,
        },
      ],
    },
    lastNumber("lastConcept"),
    {
      key: "path",
      label: "Morph option path",
      type: "itemGrid",
      required: true,
      itemsFrom: { field: "concepts", column: "id", describedBy: "name" },
      itemName: "concept",
      rowName: { one: "function", many: "functions" },
      rows: {
        from: {
          tool: MORPH_MATRIX,
          field: "matrix",
          column: "id",
          shows: [
            { key: "id", label: "Row ID" },
            { key: "functions", label: "Function ID" },
            { key: "name", label: "Function" },
          ],
          options: { column: "options", part: "solution" },
        },
      },
      cells: [{ key: "option", label: "Option", type: "pick" }],
    },
    {
      key: "conceptSketches",
      label: "Concept sketches",
      type: "drawing",
      required: true,
    },
  ],
})
