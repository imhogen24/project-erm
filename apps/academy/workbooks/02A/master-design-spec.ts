import { defineTool } from "@imhogen/engine/tools/define-tool"

import { studentRoles } from "@/db/schema"
import { roleTitle } from "@/lib/role-names"
import {
  ENV_REG_REQS,
  LIFE_PHASE_REQS,
  MASTER_SPEC,
  SYSTEM_REQS,
} from "@/lib/tool-id"
import { comparisons, ederProperties, PRIORITIES } from "@/lib/spec-lists"

import { CLOSED, completeRule, OPEN, targetCells } from "./fixed-rows"
import { lastNumber, total } from "../totals"

const requirements = [LIFE_PHASE_REQS, SYSTEM_REQS, ENV_REG_REQS].map(
  (tool) => ({
    tool,
    field: "requirements",
    column: "id",
    describedBy: "statement",
  })
)

// P1.6: each requirement as something that can be measured, and where two of them
// pull against each other. A target is stored as a comparison and its numbers,
// never as one text, so a later phase can test a measured number. The totals, and
// what is wrong beyond the cells' own rules, are in lib/spec-totals.ts.
export const masterDesignSpec = defineTool({
  id: MASTER_SPEC,
  name: "Master Design Spec",
  workbook: "02A",
  tier: "both",
  fields: [
    {
      key: "specifications",
      label: "Master design specification",
      type: "table",
      required: true,
      startsWithRow: 18,
      leastRows: 18,
      confirmRemove: true,
      columns: [
        {
          key: "id",
          label: "Spec ID",
          type: "text",
          numbered: {
            prefix: "DS-",
            digits: 3,
            keptIn: "lastSpecification",
          },
        },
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
        {
          key: "method",
          label: "Verification Method",
          type: "text",
          required: true,
        },
        {
          key: "sources",
          label: "Source Req",
          type: "select",
          multiple: true,
          options: [],
          optionsFrom: requirements,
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
    lastNumber("lastSpecification"),
    total("specificationCount", "Specifications"),
    total("fixedCount", "Fixed"),
    total("strongCount", "Strong"),
    total("wishCount", "Wish"),
    total("gapCount", "TBD or gaps"),
    {
      key: "conflicts",
      label: "Requirement conflict & trade-off log",
      type: "table",
      required: true,
      startsWithRow: 3,
      leastRows: 3,
      confirmRemove: true,
      columns: [
        {
          key: "id",
          label: "Conflict ID",
          type: "text",
          numbered: { prefix: "CNF-", digits: 2, keptIn: "lastConflict" },
        },
        {
          key: "specs",
          label: "Conflicting Specs",
          type: "select",
          multiple: true,
          options: [],
          optionsFrom: [
            {
              field: "specifications",
              column: "id",
              describedBy: "parameter",
            },
            ...requirements,
          ],
          required: true,
        },
        {
          key: "tradeOff",
          label: "Engineering Trade-Off Description",
          type: "longText",
          required: true,
        },
        {
          key: "impact",
          label: "Impact",
          type: "select",
          options: ["High", "Medium", "Low"],
          required: true,
        },
        {
          key: "resolution",
          label: "Proposed Resolution",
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
        {
          key: "verified",
          label: "Verified?",
          type: "select",
          options: ["Yes", "No"],
          required: true,
        },
      ],
    },
    lastNumber("lastConflict"),
    total("openConflictCount", "Open conflicts"),
  ],
})
