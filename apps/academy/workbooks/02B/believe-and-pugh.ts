import { defineTool } from "@imhogen/engine/tools/define-tool"

import { studentRoles } from "@/db/schema"
import { roleTitle } from "@/lib/role-names"
import { BELIEVE_AND_PUGH, CONCEPT_SYNTHESIS } from "@/lib/tool-id"

import { lastNumber, total } from "../totals"
import {
  believeCriteria,
  CLOSED,
  LEAST_CRITERIA,
  LEAST_RISKS,
  OPEN,
  WINNER,
} from "./concept-lists"

// Both matrices have the concepts of P4.2 across. Nobody adds one here.
const concepts = {
  itemsFrom: {
    tool: CONCEPT_SYNTHESIS,
    field: "concepts",
    column: "id",
    describedBy: "name",
  },
  itemName: "concept",
  rowName: { one: "criterion", many: "criteria" },
}

const unit = { type: "number" as const, min: 0, max: 1, decimals: 2 }

const told = (key: string, label: string) => ({
  key,
  label,
  type: "text" as const,
  systemFilled: true,
  wraps: true as const,
})

// A number the app works out, already as it is shown.
const worked = (key: string, label: string) => ({
  key,
  label,
  type: "number" as const,
  systemFilled: true,
})

// P4.3: how far each concept can be trusted, how well it meets the weighted criteria,
// which one wins and which risks are left. All that is worked out, the winner too, is
// in lib/concept-choice.ts.
export const believeAndPugh = defineTool({
  id: BELIEVE_AND_PUGH,
  name: "Believe & Pugh",
  workbook: "02B",
  tier: "both",
  fields: [
    {
      ...concepts,
      key: "believe",
      label: "Believe matrix",
      type: "itemGrid",
      required: true,
      rows: { fixed: [...believeCriteria] },
      cells: [
        { key: "knowledge", label: "Knowledge (K)", ...unit },
        { key: "confidence", label: "Confidence (C)", ...unit },
        { key: "believe", label: "Believe", type: "worked" },
      ],
      // Needed only in some rows (believeProblems).
      after: [{ key: "evidence", label: "Evidence", type: "longText" }],
      foot: [
        { key: "average", label: "Average" },
        { key: "meaning", label: "Meaning", across: true },
      ],
    },
    {
      ...concepts,
      key: "pugh",
      label: "Weighted Pugh matrix",
      type: "itemGrid",
      required: true,
      rows: { added: { least: LEAST_CRITERIA } },
      before: [
        {
          key: "criterion",
          label: "Selection Criterion",
          type: "text",
          required: true,
        },
        { key: "weight", label: "Weight", type: "percentage", required: true },
      ],
      cells: [
        {
          key: "score",
          label: "Score",
          type: "number",
          min: 1,
          max: 5,
          decimals: 1,
        },
        { key: "weighted", label: "Weighted", type: "worked" },
      ],
      after: [
        {
          key: "rationale",
          label: "Trade-Off Rationale",
          type: "longText",
          required: true,
        },
      ],
      foot: [{ key: "total", label: "Total" }],
    },
    {
      key: "result",
      label: "Result",
      type: "table",
      readOnly: true,
      workedOut: { noteFrom: "noWinner" },
      columns: [
        told("concept", "Concept"),
        told("screening", "Screening"),
        worked("believe", "Believe score"),
        told("meaning", "Meaning"),
        worked("pugh", "Pugh total"),
        {
          key: "result",
          label: "Result",
          type: "select",
          options: [WINNER, "-"],
          systemFilled: true,
        },
      ],
    },
    {
      key: "noWinner",
      label: "Why there is no winner",
      type: "text",
      systemFilled: true,
      hidden: true,
    },
    {
      key: "risks",
      label: "Concept risk & hypothesis register",
      type: "table",
      required: true,
      startsWithRow: LEAST_RISKS,
      leastRows: LEAST_RISKS,
      confirmRemove: true,
      columns: [
        {
          key: "id",
          label: "Risk ID",
          type: "text",
          numbered: { prefix: "RSK-C", digits: 1, keptIn: "lastRisk" },
        },
        {
          key: "risk",
          label: "Technical Risk / Hypothesis",
          type: "longText",
          required: true,
        },
        {
          key: "severity",
          label: "Severity",
          type: "select",
          options: ["Low", "Medium", "High"],
          required: true,
        },
        {
          key: "plan",
          label: "Mitigation / Verification Plan",
          type: "longText",
          required: true,
        },
        {
          key: "owner",
          label: "Owner",
          type: "select",
          multiple: true,
          options: [...studentRoles],
          optionNames: Object.fromEntries(
            studentRoles.map((role) => [role, roleTitle(role)])
          ),
          required: true,
        },
        {
          key: "status",
          label: "Status",
          type: "select",
          options: [OPEN, CLOSED],
          startsAs: OPEN,
          required: true,
        },
      ],
    },
    lastNumber("lastRisk"),
    total("openRisks", "Open risks"),
  ],
})
