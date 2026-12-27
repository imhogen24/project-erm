import { defineTool } from "@imhogen/engine/tools/define-tool"

import { PRIORITIES } from "@/lib/spec-lists"
import { CONSTR_REQS, FUNCTION_STRUCTURE, ORGANS } from "@/lib/tool-id"

import { lastNumber, total, totalInWords } from "../totals"
import { completeRule, LEAST, PENDING, VERIFIED } from "./lists"

// P5a.1 and P5a.2: what each part of the machine must do, and the loads it must stand.
// The design load, the totals and the rules beyond the cells' own are in
// lib/design-loads.ts.
export const constrReqsLoads = defineTool({
  id: CONSTR_REQS,
  name: "Constr Reqs & Loads",
  workbook: "02C",
  tier: "both",
  fields: [
    // From the approved second phase (server/phases/around-screen.ts).
    {
      key: "winningConcept",
      label: "Winning concept",
      type: "text",
      systemFilled: true,
    },
    {
      key: "requirements",
      label: "Constructional requirements",
      type: "table",
      required: true,
      startsWithRow: LEAST.requirements,
      leastRows: LEAST.requirements,
      confirmRemove: true,
      columns: [
        {
          key: "id",
          label: "RQN ID",
          type: "text",
          numbered: { prefix: "RQN-", digits: 2, keptIn: "lastRequirement" },
        },
        {
          key: "group",
          label: "Constructional Group",
          type: "text",
          required: true,
        },
        {
          key: "statement",
          label: "Requirement Statement",
          type: "longText",
          required: true,
        },
        {
          key: "links",
          label: "Linked FID / ORG",
          type: "select",
          multiple: true,
          options: [],
          optionsFrom: [
            { tool: FUNCTION_STRUCTURE, field: "functions" },
            { tool: FUNCTION_STRUCTURE, field: "evokedFunctions" },
            { tool: ORGANS, field: "organs" },
          ].map((source) => ({
            ...source,
            column: "id",
            describedBy: "name",
          })),
          required: true,
        },
        {
          key: "propertyClass",
          label: "Property Class",
          type: "text",
          required: true,
        },
        {
          key: "tolerance",
          label: "Tolerance / Target",
          type: "text",
          required: true,
        },
        {
          key: "priority",
          label: "Priority",
          type: "select",
          options: Object.keys(PRIORITIES),
          optionNames: PRIORITIES,
          required: true,
        },
        {
          key: "method",
          label: "Analysis Method",
          type: "text",
          required: true,
        },
        {
          key: "complete",
          label: "Complete?",
          type: "text",
          systemFilled: true,
          computed: completeRule,
        },
      ],
    },
    lastNumber("lastRequirement"),
    total("requirementCount", "Requirements"),
    total("fixedCount", "Fixed"),
    total("strongCount", "Strong"),
    total("wishCount", "Wish"),
    total("gapCount", "TBD or gaps"),
    {
      key: "loads",
      label: "Design loads",
      type: "table",
      required: true,
      startsWithRow: LEAST.loads,
      leastRows: LEAST.loads,
      confirmRemove: true,
      columns: [
        {
          key: "id",
          label: "Load ID",
          type: "text",
          numbered: { prefix: "LD-", digits: 2, keptIn: "lastLoad" },
        },
        {
          key: "loadCase",
          label: "Load Case / Duty Condition",
          type: "text",
          required: true,
        },
        {
          key: "assembly",
          label: "Target Assembly",
          type: "text",
          required: true,
        },
        {
          key: "nominal",
          label: "Nominal Load",
          type: "number",
          required: true,
        },
        { key: "factor", label: "Dyn Factor", type: "number", required: true },
        {
          key: "designLoad",
          label: "Design Load",
          type: "text",
          systemFilled: true,
          wraps: true,
        },
        { key: "unit", label: "Unit", type: "text", required: true },
        { key: "basis", label: "Basis", type: "text", required: true },
        {
          key: "status",
          label: "Verification",
          type: "select",
          options: [VERIFIED, PENDING],
          startsAs: PENDING,
          required: true,
        },
      ],
    },
    lastNumber("lastLoad"),
    totalInWords("loadsVerified", "Loads verified"),
  ],
})
