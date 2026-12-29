import type { JsonObject } from "@imhogen/engine/db/schema"
import type { FieldError } from "@imhogen/engine/records/validate"
import { z } from "zod"

import { tableOf } from "@/lib/gate"
import { TECH_REGISTRY } from "@/lib/tool-id"

import { keptId, list, longText, register, YES } from "../settled-tables"
import { alternatives, HIGH } from "./tables"

// The trade-offs of P4.3 as data, and what is wrong in one of their rows.

export const TOP_CANDIDATE = "Yes — Top Candidate"

const FIELD = "tradeoffs"

const written = z.string().catch("")

const optionOf = (row: JsonObject) => written.parse(row.alternative).trim()

// Each option has one row, or two could say different things of it.
function wrongOptions(payload: JsonObject | undefined) {
  const byOption = Map.groupBy(tableOf(payload, FIELD), optionOf)

  return (row: JsonObject) => {
    const option = optionOf(row)
    const isTwice = option !== "" && (byOption.get(option)?.length ?? 0) > 1

    return isTwice
      ? {
          column: "alternative",
          message: `${option} is already in another row.`,
        }
      : undefined
  }
}

export const tradeoffs = register({
  key: FIELD,
  label: "Key performance gaps, advantages & trade-offs",
  least: 4,
  plural: "trade-offs",
  settledWhen: {},
  wrongAmong: wrongOptions,
  count: { key: "tradeoffsComplete", label: "Trade-offs complete" },
  columns: [
    keptId("Trade ID", "TRD-", "lastTradeoff"),
    {
      key: "alternative",
      label: "Alternative",
      type: "select",
      options: [],
      optionsFrom: [
        {
          tool: TECH_REGISTRY,
          field: alternatives.field.key,
          column: "id",
          describedBy: "shortName",
          onlyWhere: { column: "included", is: YES },
        },
      ],
      storesId: true,
      required: true,
    },
    longText("advantage", "Primary Advantage"),
    longText("limitation", "Key Limitation / Gap"),
    list("confidence", "Evidence Confidence", [HIGH, "Medium", "Low"]),
    list("feeds", "Feeds Feasibility?", [
      TOP_CANDIDATE,
      "Yes — Backup Option",
      "Reference Benchmark",
      "Rejected",
    ]),
  ],
})

export function tradeoffProblems(payload: JsonObject): FieldError[] {
  const wrongOption = wrongOptions(payload)

  return tableOf(payload, FIELD).flatMap((row, index) => {
    const wrong = wrongOption(row)

    return wrong ? [{ field: FIELD, row: index, ...wrong }] : []
  })
}
