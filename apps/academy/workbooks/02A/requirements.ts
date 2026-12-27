import { defineTool, type ToolInput } from "@imhogen/engine/tools/define-tool"

import { ENV_REG_REQS, LIFE_PHASE_REQS, SYSTEM_REQS } from "@/lib/tool-id"
import { PRIORITIES } from "@/lib/spec-lists"

import { DRAFT, lifePhases, systemElements, VERIFIED } from "./fixed-rows"
import { lastNumber, total } from "../totals"

type Table = Extract<ToolInput["fields"][number], { type: "table" }>

type Setting = {
  id: string
  name: string
  // Of the IDs, such as "LP-" of LP-001.
  prefix: string
  // The fewest rows, on which the table also opens.
  least: number
  // What the requirement is about.
  about: Table["columns"][number]
}

// One table of requirements: what the product must do, each with an ID that every
// later phase names. The totals under it are in lib/spec-totals.ts.
const requirementsOf = ({ id, name, prefix, least, about }: Setting) =>
  defineTool({
    id,
    name,
    workbook: "02A",
    tier: "both",
    fields: [
      {
        key: "requirements",
        label: "Requirements",
        type: "table",
        required: true,
        startsWithRow: least,
        leastRows: least,
        confirmRemove: true,
        columns: [
          {
            key: "id",
            label: "Req ID",
            type: "text",
            numbered: { prefix, digits: 3, keptIn: "lastRequirement" },
          },
          about,
          {
            key: "statement",
            label: "Requirement Statement (Solution-Neutral)",
            type: "longText",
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
            key: "rationale",
            label: "Rationale / Source Need",
            type: "text",
            required: true,
          },
          {
            key: "status",
            label: "Status",
            type: "select",
            options: [DRAFT, VERIFIED],
            startsAs: DRAFT,
            required: true,
          },
        ],
      },
      lastNumber("lastRequirement"),
      total("requirementCount", "Requirements"),
      total("fixedCount", "Fixed"),
      total("strongCount", "Strong"),
      total("wishCount", "Wish"),
      total("verifiedCount", "Verified"),
    ],
  })

// P1.3: what each phase of the product's life asks of it.
export const lifePhaseReqs = requirementsOf({
  id: LIFE_PHASE_REQS,
  name: "Life Phase Reqs",
  prefix: "LP-",
  least: 12,
  about: {
    key: "lifePhase",
    label: "Life Phase",
    type: "select",
    options: [...lifePhases],
    required: true,
  },
})

// P1.4: what goes in and out, and what whoever or whatever takes part asks.
export const systemReqs = requirementsOf({
  id: SYSTEM_REQS,
  name: "System Reqs",
  prefix: "SR-",
  least: 12,
  about: {
    key: "systemElement",
    label: "System Element",
    type: "select",
    options: [...systemElements],
    required: true,
  },
})

// P1.5: safety, hygiene and the rules that apply.
export const envRegReqs = requirementsOf({
  id: ENV_REG_REQS,
  name: "Env & Reg Reqs",
  prefix: "ER-",
  least: 8,
  about: {
    key: "domain",
    label: "Reg / Env Domain",
    type: "text",
    required: true,
  },
})
