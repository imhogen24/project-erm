import type { JsonObject } from "@imhogen/engine/db/schema"
import { repeatedValues } from "@imhogen/engine/fields/own-rows"

import { tableOf } from "@/lib/gate"
import { RESEARCH_AIMS } from "@/lib/tool-id"

import {
  keptId,
  list,
  NO,
  register,
  resultOf,
  rowStates,
  text,
  YES,
} from "../settled-tables"

// The register of P3.2 as data, and how each of its rows stands.

export const INCLUDED = "Included"

export const DROPPED_AT_SCREEN = "Excluded (Screen)"

export const DROPPED_IN_FULL = "Excluded (Full)"

export const PENDING = "Pending"

const EXCLUDED = [DROPPED_AT_SCREEN, DROPPED_IN_FULL]

const table = register({
  key: "sources",
  label: "Source screening & eligibility register",
  least: 8,
  limit: "min_included_sources",
  plural: "sources",
  // Any answer but Pending settles a source (sourceStates).
  settledWhen: {},
  earlierScreens: [RESEARCH_AIMS],
  count: { key: "decidedSources", label: "Sources decided" },
  columns: [
    keptId("Source ID", "LIT-", "lastSource"),
    text("author", "Author / Org (Year)"),
    {
      ...text("title", "Title & Identifier (DOI / Patent / Standard)"),
      unique: true,
    },
    list("type", "Source Type", [
      "Journal Paper",
      "Patent (Tech)",
      "Standard / Code",
      "Technical Report",
    ]),
    {
      key: "questions",
      label: "Linked RQ",
      type: "select",
      multiple: true,
      options: [],
      optionsFrom: [
        {
          tool: RESEARCH_AIMS,
          field: "questions",
          column: "id",
          describedBy: "question",
        },
      ],
      required: true,
    },
    list("stage", "Stage Reached", [INCLUDED, ...EXCLUDED, PENDING], PENDING),
    {
      key: "reason",
      label: "Reason Excluded",
      type: "text",
      usedWhen: { column: "stage", is: EXCLUDED },
    },
    list("quality", "Quality Tier", ["High", "Medium", "Low"]),
    resultOf("include", "Include?", { [YES]: "good", [NO]: null, "-": null }),
  ],
})

export const sources = {
  ...table,
  // "Source LIT-02: the same Title & Identifier … as Source LIT-01"
  field: { ...table.field, rowName: { column: "id", fallback: "Source" } },
}

const includes = new Map([
  [INCLUDED, YES],
  [DROPPED_AT_SCREEN, NO],
  [DROPPED_IN_FULL, NO],
])

// Each source: whether its row is finished, the stage it reached, and what Include? says.
// Of two sources with one title neither is finished, or one paper would count twice.
export function sourceStates(payload: JsonObject | undefined) {
  const rows = tableOf(payload, sources.field.key)

  const repeated = new Set(
    repeatedValues(sources.field, rows).map(({ row }) => row)
  )

  return rowStates(sources, payload).map(({ id, isFinished }, index) => {
    const isWhole = isFinished && !repeated.has(index)
    const stage = isWhole ? String(rows[index]!.stage) : undefined

    return {
      id,
      isFinished: isWhole,
      stage,
      include: includes.get(stage ?? "") ?? "-",
    }
  })
}
