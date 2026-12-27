import type { JsonObject } from "@imhogen/engine/db/schema"
import { picksOf } from "@imhogen/engine/fields/multi-pick"
import { z } from "zod"

import { studentRoles } from "@/db/schema/lists"
import { roleTitle } from "@/lib/role-names"
import { STAKEHOLDER_CONTEXT } from "@/lib/tool-id"

import { keptId, list, longText, OPEN, register } from "./tables"

// The log of P1.4 as data.

const NO_CHANGE = "No change needed"

// Where an answer can have changed something, by what the list calls it.
const places = {
  "P1.1": "P1.1 Problem & Bias Filter",
  "P1.2": "P1.2 Stakeholder & Context",
  "P1.3": "P1.3 Aims, Questions & Hypotheses",
  "Project form": "Project form",
  Calendar: "Calendar",
  [NO_CHANGE]: NO_CHANGE,
}

const text = z.string().catch("")

export const clarifications = register({
  key: "clarifications",
  label: "Stakeholder clarification & validation log",
  least: 1,
  plural: "clarifications",
  foundAs: "closed",
  settledWhen: { status: "Closed" },
  wrongIn: (row: JsonObject) => {
    const picked = picksOf(text.parse(row.updatedIn))

    return picked.includes(NO_CHANGE) && picked.length > 1
      ? {
          column: "updatedIn",
          message: "Pick either the places or No change needed.",
        }
      : undefined
  },
  count: { key: "settledClarifications", label: "Clarifications closed" },
  columns: [
    keptId("Clr ID", "CLR-", "lastClarification"),
    {
      key: "date",
      label: "Date",
      type: "date",
      notFuture: true,
      required: true,
    },
    {
      key: "stakeholders",
      label: "Stakeholder",
      type: "select",
      multiple: true,
      options: [],
      optionsFrom: [
        {
          tool: STAKEHOLDER_CONTEXT,
          field: "stakeholders",
          column: "id",
          describedBy: "stakeholder",
        },
      ],
      required: true,
    },
    longText("raised", "Clarification / Feedback Raised"),
    longText("resolution", "Resolution / Action Taken"),
    {
      key: "updatedIn",
      label: "Updated In",
      type: "select",
      multiple: true,
      options: Object.keys(places),
      optionNames: places,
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
    list("status", "Status", ["Closed", OPEN], OPEN),
  ],
})
